import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import Google, {
  GoogleSigninButton,
  type GoogleUser,
} from "essential-google-signin/web";

const webClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

function App() {
  const [user, setUser] = useState<GoogleUser | null>(null);
  const [status, setStatus] = useState("Loading Google Sign-In…");
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  function showError(error: unknown) {
    setStatus(
      error instanceof Error ? error.message : "Google sign-in failed.",
    );
  }

  useEffect(() => {
    let active = true;
    setFailed(false);
    Google.configure({ webClientId }).then(
      () => {
        if (!active) return;
        setReady(true);
        setStatus("Choose a Google account to try the browser sign-in flow.");
      },
      (error) => {
        if (!active) return;
        showError(error);
        setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  async function disconnect(revoke: boolean) {
    try {
      if (revoke) await Google.revokeAccess();
      else await Google.signOut();
      setStatus(revoke ? "Access revoked." : "Signed out.");
    } catch (error) {
      showError(error);
    } finally {
      // A failed revocation may leave the user signed in. SDK cleanup can
      // also fail after the local session has already been cleared.
      setUser(await Google.getCurrentUser());
    }
  }

  return (
    <main>
      <small>essential-google-signin/web</small>
      <h1>{user ? user.name || "Signed in" : "React sign-in example"}</h1>
      <p role="status">{status}</p>
      {failed && (
        <button onClick={() => setAttempt((n) => n + 1)}>Retry setup</button>
      )}
      {user ? (
        <div className="actions">
          <button onClick={() => disconnect(false)}>Sign out</button>
          <button onClick={() => disconnect(true)}>Revoke access</button>
        </div>
      ) : (
        <GoogleSigninButton
          disabled={!ready}
          onSuccess={(account) => {
            // Send account.idToken to your server for verification before granting access.
            setUser(account);
            setStatus(`Signed in as ${account.email}`);
          }}
          onError={(error) => setStatus(`${error.message} (${error.code})`)}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
