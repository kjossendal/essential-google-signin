// Reexport the native module. On web it resolves to EssentialGoogleSigninModule.web.ts,
// and on native platforms to EssentialGoogleSigninModule.ts.
export { default } from "./EssentialGoogleSigninModule";
export * from "./EssentialGoogleSignin.types";
export {
  GoogleSigninError,
  GoogleSigninErrorCode,
  getGoogleSigninErrorCode,
  isCancelledError,
} from "./errors";

export { GoogleSigninButton, Size, Color } from "./EssentialGoogleSigninButton";
