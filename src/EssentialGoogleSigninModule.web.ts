import { NativeModule, registerWebModule } from "expo";

import type {
  ConfigureResult,
  GoogleUser,
} from "./EssentialGoogleSignin.types";
import { GoogleSigninError, GoogleSigninErrorCode } from "./errors";

const NOT_SUPPORTED =
  "essential-google-signin is not supported on web. It wraps the native " +
  "Google Sign-In SDKs (Android Credential Manager and iOS GoogleSignIn). " +
  "Gate your sign-in code on Platform.OS, or integrate Google Identity " +
  "Services for the web separately.";

function notSupported(): never {
  throw new GoogleSigninError(
    GoogleSigninErrorCode.NotSupported,
    NOT_SUPPORTED,
  );
}

class EssentialGoogleSigninModule extends NativeModule {
  /** `false` rather than a throw, so callers can gate on it without a try/catch. */
  async hasPlayServices(): Promise<boolean> {
    return false;
  }

  /** `null` rather than a throw — nobody is signed in on web, which is true. */
  async getCurrentUser(): Promise<GoogleUser | null> {
    return null;
  }

  async configure(): Promise<ConfigureResult> {
    return notSupported();
  }

  async signIn(): Promise<GoogleUser> {
    return notSupported();
  }

  async signInSilently(): Promise<GoogleUser> {
    return notSupported();
  }

  async signOut(): Promise<void> {
    return notSupported();
  }

  async revokeAccess(): Promise<void> {
    return notSupported();
  }
}

export default registerWebModule(
  EssentialGoogleSigninModule,
  "EssentialGoogleSignin",
);
