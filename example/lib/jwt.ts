/**
 * Minimal ID token decoding, for inspecting what the module hands back.
 *
 * This is the same thing the native side does to populate `GoogleUser`: read
 * the payload, don't verify the signature. Verification belongs on a server.
 * Written by hand so the example depends on no polyfills — `atob` and `Buffer`
 * are not reliably present across React Native versions.
 */

export type JwtClaims = {
  aud?: string;
  iss?: string;
  sub?: string;
  nonce?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean | string;
  [claim: string]: unknown;
};

const ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64UrlToBinary(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  let output = "";
  let buffer = 0;
  let bits = 0;

  for (const character of normalized) {
    const value = ALPHABET.indexOf(character);
    if (value === -1) continue;

    buffer = (buffer << 6) | value;
    bits += 6;

    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }

  return output;
}

function binaryToUtf8(binary: string): string {
  try {
    const percentEncoded = binary
      .split("")
      .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`)
      .join("");
    return decodeURIComponent(percentEncoded);
  } catch {
    // Names outside Latin-1 are the only realistic failure; fall back rather
    // than lose the whole payload.
    return binary;
  }
}

export function decodeJwtClaims(token: string): JwtClaims {
  const segments = token.split(".");
  if (segments.length < 2 || !segments[1]) {
    throw new Error("Not a well-formed JWT.");
  }
  return JSON.parse(binaryToUtf8(base64UrlToBinary(segments[1]))) as JwtClaims;
}

/** Human-readable time until `exp`, e.g. "expires in 58m" or "expired 3m ago". */
export function describeExpiry(exp: number | undefined): string {
  if (typeof exp !== "number") return "no exp claim";

  const seconds = Math.round(exp - Date.now() / 1000);
  const minutes = Math.round(Math.abs(seconds) / 60);
  const amount = minutes >= 1 ? `${minutes}m` : `${Math.abs(seconds)}s`;

  return seconds >= 0 ? `expires in ${amount}` : `expired ${amount} ago`;
}
