/**
 * Android may show a chooser during signInSilently(). The cancellation and
 * nonce tests have separate buttons. Only test revokeAccess() on Android,
 * where it must reject without revoking access.
 */
import EssentialGoogleSignin, {
  GoogleSigninErrorCode,
  getGoogleSigninErrorCode,
  type GoogleUser,
} from "essential-google-signin";
import { Platform } from "react-native";

import { decodeJwtClaims } from "./jwt";

export type CheckStatus = "pass" | "fail" | "skip";

export type CheckResult = {
  name: string;
  status: CheckStatus;
  detail: string;
};

const NULLABLE_FIELDS = ["name", "givenName", "familyName", "pictureUrl", "locale"] as const;

function describe(error: unknown): string {
  const code = getGoogleSigninErrorCode(error);
  const message = error instanceof Error ? error.message : String(error);
  return code ? `${code} — ${message}` : message;
}

function checkUserShape(user: GoogleUser): CheckResult {
  if (typeof user.id !== "string" || user.id.length === 0) {
    return { name: "User shape", status: "fail", detail: "id is missing" };
  }
  if (typeof user.emailVerified !== "boolean") {
    return {
      name: "User shape",
      status: "fail",
      // The pre-1.0 bug: hardcoded on iOS, and nullable on Android.
      detail: `emailVerified is ${typeof user.emailVerified}, expected boolean`,
    };
  }

  const wrong = NULLABLE_FIELDS.filter((field) => {
    const value = user[field];
    return value !== null && typeof value !== "string";
  });
  if (wrong.length > 0) {
    return {
      name: "User shape",
      status: "fail",
      detail: `${wrong.join(", ")} should be string or null`,
    };
  }

  const blanks = NULLABLE_FIELDS.filter((field) => user[field] === "");
  if (blanks.length > 0) {
    return {
      name: "User shape",
      status: "fail",
      detail: `${blanks.join(", ")} is "" — absent fields should be null`,
    };
  }

  return {
    name: "User shape",
    status: "pass",
    detail: "id, emailVerified and the nullable fields all match the types",
  };
}

function checkAudience(user: GoogleUser, webClientId: string | null): CheckResult {
  const name = "ID token audience";

  let audience: unknown;
  try {
    audience = decodeJwtClaims(user.idToken).aud;
  } catch (error) {
    return { name, status: "fail", detail: describe(error) };
  }

  if (!webClientId) {
    return { name, status: "skip", detail: "configure() returned no webClientId" };
  }
  if (audience !== webClientId) {
    return {
      name,
      status: "fail",
      // The headline 1.0.0 fix: iOS used to mint tokens for the iOS client ID,
      // so a backend verifying against the web client ID rejected every one.
      detail: `aud is ${String(audience)}, expected the web client ID`,
    };
  }

  return { name, status: "pass", detail: "aud is the web client ID" };
}

export async function runChecks(): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  let webClientId: string | null = null;

  // configure()
  try {
    const config = await EssentialGoogleSignin.configure(
      Platform.OS === "web"
        ? { webClientId: process.env.EXPO_PUBLIC_WEB_CLIENT_ID }
        : undefined,
    );
    webClientId = config.webClientId;
    results.push({
      name: "configure()",
      status: config.webClientId ? "pass" : "fail",
      detail: config.webClientId
        ? `webClientId ${config.webClientId}`
        : "resolved, but webClientId is null",
    });
  } catch (error) {
    results.push({ name: "configure()", status: "fail", detail: describe(error) });
    return results;
  }

  // hasPlayServices()
  try {
    const available = await EssentialGoogleSignin.hasPlayServices();
    results.push({
      name: "hasPlayServices()",
      status: available === (Platform.OS !== "web") ? "pass" : "fail",
      detail:
        Platform.OS === "web"
          ? "not applicable"
          : available
          ? "available"
          : "too old or missing — Credential Manager needs 23.08.15+",
    });
  } catch (error) {
    results.push({
      name: "hasPlayServices()",
      status: "fail",
      detail: describe(error),
    });
  }

  // getCurrentUser() — null is a valid answer, a wrong shape is not.
  let current: GoogleUser | null = null;
  try {
    current = await EssentialGoogleSignin.getCurrentUser();
    results.push({
      name: "getCurrentUser()",
      status: "pass",
      detail: current ? `signed in as ${current.email}` : "null (nobody signed in)",
    });
  } catch (error) {
    results.push({
      name: "getCurrentUser()",
      status: "fail",
      detail: describe(error),
    });
  }

  if (Platform.OS === "web") {
    if (current) {
      results.push(checkUserShape(current), checkAudience(current, webClientId));
    }
    return results;
  }

  // signInSilently() — a miss is the expected first-launch outcome, not a failure.
  let restored: GoogleUser | null = null;
  try {
    restored = await EssentialGoogleSignin.signInSilently();
    results.push({
      name: "signInSilently()",
      status: "pass",
      detail: `restored ${restored.email}`,
    });
  } catch (error) {
    const code = getGoogleSigninErrorCode(error);
    const noCredential = code === GoogleSigninErrorCode.NoCredential;
    const cancelled = code === GoogleSigninErrorCode.Cancelled;
    results.push({
      name: "signInSilently()",
      status: cancelled ? "skip" : noCredential ? "pass" : "fail",
      detail: noCredential
        ? "ERR_NO_CREDENTIAL (nobody signed in — expected)"
        : describe(error),
    });
  }

  const user = restored ?? current;
  if (user) {
    results.push(checkUserShape(user));
    results.push(checkAudience(user, webClientId));
  } else {
    results.push({
      name: "User shape",
      status: "skip",
      detail: "sign in first",
    });
    results.push({
      name: "ID token audience",
      status: "skip",
      detail: "sign in first",
    });
  }

  // revokeAccess() — only safe to call where it is documented to reject.
  if (Platform.OS === "android") {
    try {
      await EssentialGoogleSignin.revokeAccess();
      results.push({
        name: "revokeAccess() contract",
        status: "fail",
        detail: "resolved, but Android should reject with ERR_NOT_SUPPORTED",
      });
    } catch (error) {
      const code = getGoogleSigninErrorCode(error);
      results.push({
        name: "revokeAccess() contract",
        status: code === GoogleSigninErrorCode.NotSupported ? "pass" : "fail",
        detail:
          code === GoogleSigninErrorCode.NotSupported
            ? "rejects with ERR_NOT_SUPPORTED as documented"
            : describe(error),
      });
    }
  } else {
    results.push({
      name: "revokeAccess() contract",
      status: "skip",
      detail: "would really revoke on iOS — use the button",
    });
  }

  return results;
}
