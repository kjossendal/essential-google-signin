import EssentialGoogleSignin, {
  Color,
  GoogleSigninButton,
  GoogleSigninErrorCode,
  Size,
  getGoogleSigninErrorCode,
  isCancelledError,
  type GoogleUser,
} from "essential-google-signin";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { runChecks, type CheckResult } from "./lib/checks";
import { decodeJwtClaims, describeExpiry, type JwtClaims } from "./lib/jwt";

const isNative = Platform.OS === "ios" || Platform.OS === "android";

export default function App() {
  const [user, setUser] = useState<GoogleUser | null>(null);
  const [status, setStatus] = useState("Starting…");
  const [webClientId, setWebClientId] = useState<string | null>(null);
  const [checks, setChecks] = useState<CheckResult[] | null>(null);
  const [showRawUser, setShowRawUser] = useState(false);

  const [attempt, setAttempt] = useState(0);
  const [setupFailed, setSetupFailed] = useState(false);

  useEffect(() => {
    setSetupFailed(false);
    setStatus("Starting…");

    let cancelled = false;

    (async () => {
      try {
        const config = await EssentialGoogleSignin.configure(
          isNative ? undefined : { webClientId: process.env.EXPO_PUBLIC_WEB_CLIENT_ID },
        );
        if (cancelled) return;
        setWebClientId(config.webClientId);
        if (!isNative) {
          setStatus("Sign in to continue.");
          return;
        }
        setStatus(`Configured — web client ID ${config.webClientId ?? "missing"}`);

        // Android may show an account chooser even for returning users.
        const restored = await EssentialGoogleSignin.signInSilently();
        if (cancelled) return;
        setUser(restored);
        setStatus(`Restored session for ${restored.email}`);
      } catch (error) {
        if (cancelled) return;
        if (
          isCancelledError(error) ||
          getGoogleSigninErrorCode(error) === GoogleSigninErrorCode.NoCredential
        ) {
          setStatus("Sign in to continue.");
          return;
        }
        setSetupFailed(true);
        setStatus(`Setup failed: ${describe(error)}`);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const signIn = useCallback(async () => {
    try {
      const result = await EssentialGoogleSignin.signIn();
      setUser(result);
      setStatus(`Signed in as ${result.email}`);
    } catch (error) {
      // Cancellation is a normal outcome, not something to show as an error.
      if (isCancelledError(error)) {
        setStatus("Sign-in cancelled.");
        return;
      }
      setStatus(`Sign-in failed: ${describe(error)}`);
    }
  }, []);

  const disconnect = useCallback(async (revoke: boolean) => {
    try {
      if (revoke) await EssentialGoogleSignin.revokeAccess();
      else await EssentialGoogleSignin.signOut();
      setStatus(revoke ? "Access revoked." : "Signed out.");
    } catch (error) {
      if (revoke && getGoogleSigninErrorCode(error) === GoogleSigninErrorCode.NotSupported) {
        setStatus("Revoking on-device is iOS-only — revoke from your backend.");
        return;
      }
      setStatus(`${revoke ? "Revoke" : "Sign-out"} failed: ${describe(error)}`);
      if (isNative) return;
    }
    // Web SDK cleanup can fail after the local user has been cleared.
    setUser(isNative ? null : await EssentialGoogleSignin.getCurrentUser());
    setChecks(null);
    setShowRawUser(false);
  }, []);

  /**
   * Expects you to dismiss the sheet. Cancellation is the most common
   * non-error outcome of a sign-in, and before 1.0.0 it was indistinguishable
   * from a real failure — so it is worth asserting explicitly.
   */
  const cancelTest = useCallback(async () => {
    setStatus("Dismiss the Google sheet to run the check…");
    try {
      await EssentialGoogleSignin.signIn();
      setStatus("❌ Cancel test: signed in instead. Dismiss the sheet to test.");
    } catch (error) {
      const code = getGoogleSigninErrorCode(error);
      setStatus(
        code === GoogleSigninErrorCode.Cancelled
          ? "✅ Cancel test: got ERR_SIGN_IN_CANCELLED."
          : `❌ Cancel test: expected ERR_SIGN_IN_CANCELLED, got ${describe(error)}`,
      );
    }
  }, []);

  /**
   * Sends a nonce and asserts the token comes back carrying it. This is the
   * only path that rejects when Google omits the claim, so a plain sign-in
   * does not cover it.
   */
  const nonceTest = useCallback(async () => {
    // A real nonce comes from your server, which then compares it too.
    const nonce = `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
    setStatus("Sign in to run the nonce round-trip…");

    try {
      const result = await EssentialGoogleSignin.signIn({ nonce });
      setUser(result);

      const returned = decodeJwtClaims(result.idToken).nonce;
      setStatus(
        returned === nonce
          ? "✅ Nonce test: the token carries the nonce that was sent."
          : `❌ Nonce test: sent ${nonce}, token has ${String(returned)}`,
      );
    } catch (error) {
      if (isCancelledError(error)) {
        setStatus("Nonce test cancelled.");
        return;
      }
      setStatus(`❌ Nonce test: ${describe(error)}`);
    }
  }, []);

  const runAllChecks = useCallback(async () => {
    setStatus("Running checks…");
    setChecks(null);
    const results = await runChecks();
    setChecks(results);

    const failed = results.filter((r) => r.status === "fail").length;
    setStatus(
      failed === 0
        ? `✅ ${results.length} checks, none failed.`
        : `❌ ${failed} of ${results.length} checks failed.`,
    );
  }, []);

  const claims: JwtClaims | null = user ? safeDecode(user.idToken) : null;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading}>essential-google-signin</Text>
        <Text style={styles.status}>{status}</Text>

        <Group title="Session">
          {user ? (
            <View style={styles.stack}>
              <Field label="Name" value={user.name} />
              <Field label="Email" value={user.email} />
              <Field label="Email verified" value={String(user.emailVerified)} />
              <Field label="Google ID" value={user.id} />
              <Field label="Given / family" value={`${user.givenName} / ${user.familyName}`} />
              <Field label="Locale" value={user.locale} />
              <Button
                title={showRawUser ? "Hide raw user" : "Show raw user"}
                onPress={() => setShowRawUser((shown) => !shown)}
              />
              {showRawUser ? (
                // Shows null vs "" — absent fields must be null in 1.0.0.
                <Text style={styles.code}>
                  {JSON.stringify({ ...user, idToken: "…" }, null, 2)}
                </Text>
              ) : null}
              <Button title="Sign out" onPress={() => disconnect(false)} />
              <Button title="Revoke access" onPress={() => disconnect(true)} />
            </View>
          ) : (
            <View style={styles.stack}>
              {setupFailed && (
                <Button title="Retry setup" onPress={() => setAttempt((value) => value + 1)} />
              )}
              {isNative && <Text style={styles.hint}>Callbacks (onSuccess / onError)</Text>}
              <GoogleSigninButton
                size={Size.Wide}
                color={Color.Light}
                disabled={!webClientId}
                onSuccess={(result) => {
                  setUser(result);
                  setStatus(`Signed in as ${result.email}`);
                  setChecks(null);
                }}
                onError={(error) =>
                  setStatus(
                    error.code === GoogleSigninErrorCode.Cancelled
                      ? `Sign-in cancelled. (${error.code})`
                      : `Sign-in failed: ${error.message} (${error.code})`,
                  )
                }
              />
              {isNative && (
                <>
                  <Text style={styles.hint}>Manual sign-in (onPress)</Text>
                  <GoogleSigninButton
                    size={Size.Wide}
                    color={Color.Dark}
                    disabled={!webClientId}
                    onPress={signIn}
                  />
                </>
              )}
            </View>
          )}
        </Group>

        {claims ? (
          <Group title="ID token">
            <View style={styles.stack}>
              <Verdict
                ok={Boolean(webClientId) && claims.aud === webClientId}
                label={
                  claims.aud === webClientId
                    ? "aud is the web client ID"
                    : `aud is ${String(claims.aud)}, expected the web client ID`
                }
              />
              <Field label="Issuer" value={claims.iss ?? null} />
              <Field label="Subject" value={claims.sub ?? null} />
              <Field label="Nonce" value={claims.nonce ?? null} />
              <Field label="Expiry" value={describeExpiry(claims.exp)} />
              <Field label="email_verified claim" value={String(claims.email_verified)} />
            </View>
          </Group>
        ) : null}

        {webClientId && (
          <Group title="Checks">
            <View style={styles.stack}>
              <Button title="Run checks" onPress={runAllChecks} />
              {checks?.map((check) => (
                <View key={check.name} style={styles.checkRow}>
                  <Text style={styles.checkName}>
                    {icon(check.status)} {check.name}
                  </Text>
                  <Text style={styles.checkDetail}>{check.detail}</Text>
                </View>
              ))}
            </View>
          </Group>
        )}

        {isNative && (
          <>
            <Group title="Interactive checks">
              <View style={styles.stack}>
                <Text style={styles.hint}>Each of these needs you to act.</Text>
                <Button title="Cancel test (dismiss the sheet)" onPress={cancelTest} />
                <Button title="Nonce round-trip (sign in)" onPress={nonceTest} />
              </View>
            </Group>

            <Group title="Diagnostics">
              <View style={styles.stack}>
                <Button
                  title="Check Play Services"
                  onPress={async () => {
                    const available = await EssentialGoogleSignin.hasPlayServices();
                    Alert.alert("Play Services", String(available));
                  }}
                />
                <Button
                  title="Read current user"
                  onPress={async () => {
                    const current = await EssentialGoogleSignin.getCurrentUser();
                    Alert.alert("Current user", current?.email ?? "none");
                  }}
                />
              </View>
            </Group>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function safeDecode(idToken: string): JwtClaims | null {
  try {
    return decodeJwtClaims(idToken);
  } catch {
    return null;
  }
}

function icon(status: CheckResult["status"]) {
  return status === "pass" ? "✅" : status === "fail" ? "❌" : "⏭️";
}

function describe(error: unknown) {
  const code = getGoogleSigninErrorCode(error);
  const message = error instanceof Error ? error.message : String(error);
  return code ? `${code} — ${message}` : message;
}

function Group(props: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{props.title}</Text>
      {props.children}
    </View>
  );
}

function Field(props: { label: string; value: string | null }) {
  return (
    <Text style={styles.field}>
      {props.label}: <Text style={styles.fieldValue}>{props.value ?? "—"}</Text>
    </Text>
  );
}

function Verdict(props: { ok: boolean; label: string }) {
  return (
    <Text style={[styles.verdict, props.ok ? styles.verdictOk : styles.verdictBad]}>
      {props.ok ? "✅" : "❌"} {props.label}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#eef1f5" },
  content: { padding: 20, gap: 16 },
  heading: { fontSize: 26, fontWeight: "600" },
  status: { color: "#5c6474" },
  group: { backgroundColor: "#fff", borderRadius: 10, padding: 16, gap: 12 },
  groupTitle: { fontSize: 17, fontWeight: "600" },
  stack: { gap: 10, alignItems: "flex-start" },
  hint: { color: "#6b7585", fontSize: 13 },
  field: { color: "#3d4653" },
  fieldValue: { fontWeight: "600" },
  code: {
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontSize: 12,
    color: "#14181f",
    backgroundColor: "#f2f4f8",
    padding: 10,
    borderRadius: 4,
    alignSelf: "stretch",
  },
  verdict: { fontWeight: "600" },
  verdictOk: { color: "#2f6b58" },
  verdictBad: { color: "#a92b1c" },
  checkRow: { gap: 2, alignSelf: "stretch" },
  checkName: { color: "#14181f", fontWeight: "600" },
  checkDetail: { color: "#6b7585", fontSize: 13 },
});
