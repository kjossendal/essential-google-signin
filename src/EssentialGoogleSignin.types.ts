import type { ViewProps } from "react-native";

/**
 * Profile fields for a signed-in Google account.
 *
 * Both platforms build this from the claims of the same `idToken`, so the shape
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
   * The JWT to send to your backend. Its `aud` is your **web** client ID on both
   * platforms, so one verification path covers iOS and Android.
   */
  idToken: string;
};

/** @deprecated Renamed to {@link GoogleUser} in 1.0.0. */
export type GoogleUserData = GoogleUser;

export type ConfigureOptions = {
  /**
   * Android only. When `true` (the default), Credential Manager may sign a
   * returning user in without showing the account chooser. Set `false` to always
   * show it.
   */
  androidAutoSelectEnabled?: boolean;
};

/**
 * The client IDs the native side resolved. Values that don't apply to the
 * running platform are `null`.
 */
export type ConfigureResult = {
  /** Android: from the manifest. iOS: the server client ID, when configured. */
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
   * Generate it on your server and compare it there too; that is what makes it
   * replay protection rather than decoration. When omitted, a random nonce is
   * generated and checked locally.
   */
  nonce?: string;
};

export type GoogleSigninButtonProps = ViewProps & {
  size?: number;
  color?: "dark" | "light";
  disabled?: boolean;
  onPress?: () => void;
};
