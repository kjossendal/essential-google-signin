/**
 * Error codes shared by both platforms.
 *
 * Every rejection from this module carries one of these on `error.code`, so a
 * single `catch` handles iOS and Android the same way. Use
 * {@link getGoogleSigninErrorCode} to read it safely.
 */
export const GoogleSigninErrorCode = {
  /** The user dismissed the sheet or the sign-in dialog. Not a failure. */
  Cancelled: "ERR_SIGN_IN_CANCELLED",
  /** No eligible Google account. Expected from `signInSilently()`. */
  NoCredential: "ERR_NO_CREDENTIAL",
  /** `signIn()` was called before `configure()` resolved. */
  NotConfigured: "ERR_NOT_CONFIGURED",
  /** Client IDs are missing from the native config — check the config plugin. */
  Config: "ERR_CONFIG",
  /** Android only: Google Play Services is missing or out of date. */
  PlayServicesUnavailable: "ERR_PLAY_SERVICES_UNAVAILABLE",
  /** The ID token could not be decoded, or its nonce did not match. */
  Token: "ERR_TOKEN",
  /** No activity (Android) or view controller (iOS) to present the flow on. */
  NoUiContext: "ERR_NO_UI_CONTEXT",
  /** The call has no equivalent on this platform. */
  NotSupported: "ERR_NOT_SUPPORTED",
  SignInFailed: "ERR_SIGN_IN_FAILED",
  SignOutFailed: "ERR_SIGN_OUT_FAILED",
} as const;

export type GoogleSigninErrorCode =
  (typeof GoogleSigninErrorCode)[keyof typeof GoogleSigninErrorCode];

/** Error thrown by the web fallback, which has no native module behind it. */
export class GoogleSigninError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "GoogleSigninError";
    this.code = code;
  }
}

/**
 * Reads the error code off a rejection, or `null` if it isn't one of ours.
 * Safe to call on anything — `catch` gives you `unknown`.
 */
export function getGoogleSigninErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

/**
 * Whether the user backed out of the flow. Worth its own helper because
 * cancellation is the most common non-error outcome of a sign-in.
 */
export function isCancelledError(error: unknown): boolean {
  return getGoogleSigninErrorCode(error) === GoogleSigninErrorCode.Cancelled;
}
