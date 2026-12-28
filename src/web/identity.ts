import { GoogleSigninError, GoogleSigninErrorCode as Code } from "../errors";

// Only the GIS ID-token API is needed. Keep OAuth access tokens out of this flow.
export type CredentialResponse = { credential?: string; state?: string };

export type ButtonOptions = {
  type: "standard" | "icon";
  theme: "outline" | "filled_black";
  size: "large";
  width?: number;
};

export interface GoogleIdentity {
  initialize(options: {
    client_id: string;
    nonce?: string;
    callback: (response: CredentialResponse) => void;
  }): void;
  renderButton(
    element: HTMLElement,
    options: ButtonOptions & { state: string },
  ): void;
  disableAutoSelect(): void;
  revoke(
    id: string,
    callback: (result: { successful: boolean; error?: string }) => void,
  ): void;
}

const SCRIPT_URL = "https://accounts.google.com/gsi/client";
const failedScripts = new WeakSet<HTMLScriptElement>();

function identity() {
  return (
    window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }
  ).google?.accounts?.id;
}

// configure() shares the pending promise. Also support a host-loaded script.
export async function loadIdentity(): Promise<GoogleIdentity> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new GoogleSigninError(
      Code.NoUiContext,
      "Configure Google Sign-In in a browser effect.",
    );
  }
  const loaded = identity();
  if (loaded) return loaded;

  return new Promise((resolve, reject) => {
    const hostScript = document.querySelector<HTMLScriptElement>(
      `script[src="${SCRIPT_URL}"]`,
    );
    // A failed host tag remains in the DOM and won't emit another load event.
    const existing =
      hostScript && !failedScripts.has(hostScript) ? hostScript : null;
    const script = existing ?? document.createElement("script");
    const timer = setTimeout(failed, 15000);

    function cleanup() {
      clearTimeout(timer);
      script.removeEventListener("load", ready);
      script.removeEventListener("error", failed);
    }
    function failed() {
      cleanup();
      if (existing) failedScripts.add(existing);
      else script.remove();
      reject(
        new GoogleSigninError(
          Code.SignInFailed,
          "Could not load Google Identity Services. Check your network and content security policy.",
        ),
      );
    }
    function ready() {
      const api = identity();
      if (!api) return failed();
      cleanup();
      resolve(api);
    }

    script.addEventListener("load", ready);
    script.addEventListener("error", failed);
    if (!existing) {
      try {
        script.async = true;
        script.src = SCRIPT_URL;
        document.head.appendChild(script);
      } catch {
        failed();
      }
    }
  });
}

export function revoke(identity: GoogleIdentity, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => fail("Google did not confirm revocation."),
      15000,
    );
    function fail(message: string) {
      clearTimeout(timer);
      reject(new GoogleSigninError(Code.SignOutFailed, message));
    }
    try {
      identity.revoke(id, (result) => {
        if (!result?.successful)
          return fail(result?.error || "Could not revoke Google access.");
        clearTimeout(timer);
        resolve();
      });
    } catch {
      fail("Could not revoke Google access.");
    }
  });
}
