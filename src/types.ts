import type { GoogleSigninError } from "./errors";

/**
 * Profile fields for a signed-in Google account.
 *
 * All platforms build this from the claims of the Google ID token, so the shape
 * and the values match everywhere. Fields Google omits come back as `null`
 * rather than an empty string, so "absent" is distinguishable from "empty".
 */
export type GoogleUser = {
  /** Google's stable identifier for the account — the `sub` claim. */
  id: string;
  email: string;
  /** Whether Google has verified the address. `false` when the claim is absent. */
  emailVerified: boolean;
  name: string | null;
  givenName: string | null;
  familyName: string | null;
  pictureUrl: string | null;
  /** Present when the token carries a `locale` claim. In practice, Android only. */
  locale: string | null;
  /**
   * The JWT to send to your backend. Its `aud` is your **web** client ID across
   * Android, iOS and web.
   */
  idToken: string;
};

/** @deprecated Renamed to {@link GoogleUser} in 1.0.0. */
export type GoogleUserData = GoogleUser;

export type ConfigureOptions = {
  /** Required on web. Native platforms use the config plugin instead. */
  webClientId?: string;
  /** Optional server-issued nonce for the web page's Google button flow. */
  webNonce?: string;
  /**
   * Android only. When `true` (the default), Credential Manager may sign a
   * returning user in without showing the account chooser. Set `false` to always
   * show it.
   */
  androidAutoSelectEnabled?: boolean;
};

/**
 * The resolved client IDs. Values that don't apply to the
 * running platform are `null`.
 */
export type ConfigureResult = {
  /** On web, the ID passed to configure(). On native, the configured server client ID. */
  webClientId: string | null;
  /** Android only, and informational — Credential Manager never sends it. */
  androidClientId: string | null;
  /** iOS only. */
  iosClientId: string | null;
};

export type SignInOptions = {
  /**
   * A nonce to bind the token to this request. It is sent verbatim, returned in
   * the token's `nonce` claim, and checked against what was sent before the
   * promise resolves — a mismatch rejects with `ERR_TOKEN`.
   *
   * Generate it on your server and compare it there too. When omitted, Android
   * generates a random nonce and iOS uses the SDK default.
   */
  nonce?: string;
};

export type ButtonOptions = {
  size?: number;
  color?: "dark" | "light";
  disabled?: boolean;
  /** Opt in to button-managed sign-in. Required for a visible web button. */
  onSuccess?: (user: GoogleUser) => void;
  /** Button-managed failures, including cancellation. Handle configure() separately. */
  onError?: (error: GoogleSigninError) => void;
};
