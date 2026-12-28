import { GoogleSigninError, GoogleSigninErrorCode } from "../errors";
import type { GoogleUser } from "../types";

export type WebSession = { user: GoogleUser; expiresAt: number };

function text(value: unknown) {
  return typeof value === "string" && value.length ? value : null;
}

// Decode the SDK response for display. The backend must verify the signature,
// audience, issuer, expiry and any server-issued nonce before trusting it.
export function readCredential(
  idToken: string | undefined,
  clientId: string,
  nonce?: string,
): WebSession {
  const invalid = (cause?: unknown) =>
    new GoogleSigninError(
      GoogleSigninErrorCode.Token,
      "Invalid or expired Google ID token.",
      cause,
    );
  if (!idToken || typeof idToken !== "string") throw invalid();
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts.every((part) => /^[\w-]+$/.test(part)))
    throw invalid();

  let claims: Record<string, unknown>;
  try {
    const binary = atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    claims = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
  } catch (cause) {
    throw invalid(cause);
  }

  const id = text(claims?.sub);
  if (
    !id ||
    claims.aud !== clientId ||
    (claims.iss !== "https://accounts.google.com" &&
      claims.iss !== "accounts.google.com") ||
    typeof claims.exp !== "number" ||
    !Number.isFinite(claims.exp * 1000) ||
    claims.exp * 1000 <= Date.now()
  ) {
    throw invalid();
  }
  if (nonce !== undefined && claims.nonce !== nonce) {
    throw new GoogleSigninError(
      GoogleSigninErrorCode.Token,
      "Missing or mismatched Google ID token nonce.",
    );
  }

  return {
    expiresAt: claims.exp * 1000,
    user: {
      id,
      email: text(claims.email) ?? "",
      emailVerified:
        claims.email_verified === true || claims.email_verified === "true",
      name: text(claims.name),
      givenName: text(claims.given_name),
      familyName: text(claims.family_name),
      pictureUrl: text(claims.picture),
      locale: text(claims.locale),
      idToken,
    },
  };
}
