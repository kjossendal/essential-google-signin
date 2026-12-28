/**
 * Google Sign-In error codes across native and web.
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
  /** Missing or conflicting client settings. */
  Config: "ERR_CONFIG",
  /** Android only: Google Play Services is missing or out of date. */
  PlayServicesUnavailable: "ERR_PLAY_SERVICES_UNAVAILABLE",
  /** The ID token could not be decoded, or its nonce did not match. */
  Token: "ERR_TOKEN",
  /** No activity, view controller or browser document is available. */
  NoUiContext: "ERR_NO_UI_CONTEXT",
  /** The call has no equivalent on this platform. */
  NotSupported: "ERR_NOT_SUPPORTED",
  SignInFailed: "ERR_SIGN_IN_FAILED",
  SignOutFailed: "ERR_SIGN_OUT_FAILED",
} as const;

export type GoogleSigninErrorCode =
  (typeof GoogleSigninErrorCode)[keyof typeof GoogleSigninErrorCode];

const knownCodes = new Set<string>(Object.values(GoogleSigninErrorCode));

function isKnownCode(code: string): code is GoogleSigninErrorCode {
  return knownCodes.has(code);
}

/** Error delivered by GoogleSigninButton on all platforms and by the web API. */
export class GoogleSigninError extends Error {
  readonly code: GoogleSigninErrorCode;

  /** Accept string codes from existing callers, normalizing unrecognized values. */
  constructor(
    code: string,
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "GoogleSigninError";
    this.code = isKnownCode(code) ? code : GoogleSigninErrorCode.SignInFailed;
    // Keep the original error non-enumerable even on engines without ErrorOptions.
    Object.defineProperty(this, "cause", { enumerable: false });
  }
}

/** Normalize native bridge rejections and SDK exceptions at the button boundary. */
export function toGoogleSigninError(
  cause: unknown,
  fallback = "Google sign-in failed.",
): GoogleSigninError {
  if (cause instanceof GoogleSigninError && isKnownCode(cause.code))
    return cause;

  const message =
    typeof cause === "object" && cause !== null && "message" in cause
      ? cause.message
      : cause;
  return new GoogleSigninError(
    getGoogleSigninErrorCode(cause) ?? GoogleSigninErrorCode.SignInFailed,
    typeof message === "string" && message ? message : fallback,
    cause,
  );
}

/**
 * Reads any string code off a rejection, or `null` if it has none.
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
