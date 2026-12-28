import {
  GoogleSigninError,
  GoogleSigninErrorCode as Code,
  toGoogleSigninError,
} from "../errors";
import type {
  ConfigureOptions,
  ConfigureResult,
  GoogleUser,
  SignInOptions,
} from "../types";
import {
  loadIdentity,
  revoke,
  type GoogleIdentity,
  type ButtonOptions,
  type CredentialResponse,
} from "./identity";
import { readCredential, type WebSession } from "./user";

// GIS provides one configuration and credential callback per page. Route results
// by the state Google echoes for each rendered button, including after remounts.
type Setup = { clientId: string; nonce?: string; ready: Promise<void> };
let setup: Setup | undefined;
let api: GoogleIdentity | undefined;
let session: WebSession | undefined;
let nonceUsed = false;
let sequence = 0;
const buttons = new Set<(afterLogin?: boolean) => void>();
const handlers = new Map<string, (token?: string) => void>();

async function configure(
  options: ConfigureOptions = {},
): Promise<ConfigureResult> {
  const { webClientId: clientId, webNonce: nonce } = options;
  if (
    typeof clientId !== "string" ||
    !/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)
  ) {
    throw new GoogleSigninError(
      Code.Config,
      "Pass a Web application client ID to configure({ webClientId }).",
    );
  }
  if (nonce !== undefined && (typeof nonce !== "string" || !nonce.trim())) {
    throw new GoogleSigninError(
      Code.Config,
      "webNonce must be a non-empty string.",
    );
  }
  if (setup && (setup.clientId !== clientId || setup.nonce !== nonce)) {
    throw new GoogleSigninError(
      Code.Config,
      "Google Identity Services is already configured. Use one client ID and nonce per page.",
    );
  }
  if (!setup) {
    const ready = loadIdentity()
      .then((identity) => {
        identity.initialize({
          client_id: clientId,
          nonce,
          callback: ({ state, credential }: CredentialResponse) => {
            if (state) handlers.get(state)?.(credential);
          },
        });
        api = identity;
      })
      .catch((error) => {
        setup = undefined;
        if (error instanceof GoogleSigninError) throw error;
        throw new GoogleSigninError(
          Code.Config,
          "Could not initialize Google Identity Services.",
        );
      });
    setup = { clientId, nonce, ready };
    await ready;
    buttons.forEach((render) => render());
  } else {
    await setup.ready;
  }
  return { webClientId: clientId, androidClientId: null, iosClientId: null };
}

export function mountButton(
  element: HTMLElement,
  options: ButtonOptions,
  onSuccess: (user: GoogleUser) => void,
  onError: (error: GoogleSigninError) => void,
) {
  let state = "";
  function clear() {
    handlers.delete(state);
    element.replaceChildren();
  }
  function render(afterLogin = false) {
    if (!api || !setup) return;
    if (afterLogin && handlers.has(state)) return;
    clear();
    if (nonceUsed) {
      if (session) return;
      onError(
        new GoogleSigninError(
          Code.Config,
          "Start a new page with a fresh webNonce to sign in again.",
        ),
      );
      return;
    }
    const { clientId, nonce } = setup;
    state = `google-signin-${++sequence}`;
    handlers.set(state, (credential) => {
      try {
        session = readCredential(credential, clientId, nonce);
      } catch (error) {
        onError(toGoogleSigninError(error));
        return;
      }
      // Invalidate every open chooser before calling application code. A redraw
      // is maintenance for the next login, never a second outcome for this one.
      handlers.clear();
      nonceUsed = nonce !== undefined;
      const current = session;
      try {
        onSuccess({ ...current.user });
      } finally {
        if (session === current) buttons.forEach((refresh) => refresh(true));
      }
    });
    try {
      api.renderButton(element, { ...options, state });
    } catch (cause) {
      clear();
      if (afterLogin) {
        console.warn(
          "Could not refresh the Google button after sign-in.",
          cause,
        );
        return;
      }
      onError(
        toGoogleSigninError(cause, "Could not render the Google button."),
      );
    }
  }
  buttons.add(render);
  render();
  return () => {
    buttons.delete(render);
    clear();
  };
}

async function getCurrentUser(): Promise<GoogleUser | null> {
  if (session && session.expiresAt <= Date.now()) session = undefined;
  return session ? { ...session.user } : null;
}

async function signOut(): Promise<void> {
  session = undefined;
  handlers.clear();
  try {
    api?.disableAutoSelect();
  } catch (cause) {
    throw new GoogleSigninError(
      Code.SignOutFailed,
      "Could not disable automatic Google sign-in.",
      cause,
    );
  } finally {
    buttons.forEach((render) => render());
  }
}

async function revokeAccess(): Promise<void> {
  if (!api)
    throw new GoogleSigninError(
      Code.NotConfigured,
      "Await configure() before revoking access.",
    );
  const current = session;
  if (!current || current.expiresAt <= Date.now()) {
    throw new GoogleSigninError(
      Code.NoCredential,
      "Sign in before revoking access.",
    );
  }
  await revoke(api, current.user.id);
  if (session === current) await signOut();
}

export const client = {
  configure,
  getCurrentUser,
  signOut,
  revokeAccess,
  async hasPlayServices() {
    return false;
  },
  async signIn(_options?: SignInOptions): Promise<GoogleUser> {
    throw new GoogleSigninError(
      Code.NotSupported,
      "Use GoogleSigninButton with onSuccess on web.",
    );
  },
  async signInSilently(): Promise<GoogleUser> {
    throw new GoogleSigninError(
      Code.NotSupported,
      "Silent Google sign-in is unavailable on web.",
    );
  },
};
