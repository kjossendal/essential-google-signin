import { NativeModule, requireNativeModule } from "expo";

import type {
  ConfigureOptions,
  ConfigureResult,
  GoogleUser,
  SignInOptions,
} from "./EssentialGoogleSignin.types";

declare class EssentialGoogleSigninModule extends NativeModule {
  /**
   * Whether Google Play Services is available. Always true on iOS and false
   * on web. Only use this check on Android.
   */
  hasPlayServices(): Promise<boolean>;

  /**
   * Reads the client IDs the config plugin wrote into the native project —
   * AndroidManifest.xml on Android, Info.plist on iOS — and prepares the
   * platform SDK. On web, pass webClientId at runtime in a browser effect.
   *
   * @throws `ERR_CONFIG` when the client IDs are missing.
   */
  configure(options?: ConfigureOptions): Promise<ConfigureResult>;

  /**
   * Runs the native interactive sign-in flow. Web requires GoogleSigninButton.
   *
   * @throws `ERR_SIGN_IN_CANCELLED` when the user backs out — check for this
   * before treating a rejection as a failure.
   */
  signIn(options?: SignInOptions): Promise<GoogleUser>;

  /**
   * Restores the saved iOS session or requests a previously authorized Android
   * account. Android can still show an account chooser. Unsupported on web.
   *
   * @throws `ERR_SIGN_IN_CANCELLED` if the Android chooser is dismissed.
   * @throws `ERR_NO_CREDENTIAL` when nobody is signed in — the expected outcome
   * on a first launch, not an error worth surfacing.
   */
  signInSilently(): Promise<GoogleUser>;

  /**
   * The currently signed-in user, or `null`.
   *
   * Reads the in-memory user. After a restart, use `signInSilently()` to
   * restore the iOS session or request a returning Android account. On web,
   * the user is cleared on reload and unavailable after token expiry.
   */
  getCurrentUser(): Promise<GoogleUser | null>;

  /** Clears the local session. Does not revoke the grant. */
  signOut(): Promise<void>;

  /**
   * Revokes the app's access to the account entirely.
   *
   * Available on iOS and web. Android's Credential Manager ID-token flow holds no grant to
   * revoke on-device, so this rejects with `ERR_NOT_SUPPORTED` there — revoke
   * server-side instead.
   */
  revokeAccess(): Promise<void>;
}

// This call loads the native module object from the JSI.
export default requireNativeModule<EssentialGoogleSigninModule>(
  "EssentialGoogleSignin",
);
