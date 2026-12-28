import Google, {
  GoogleSigninError,
  GoogleSigninErrorCode,
  getGoogleSigninErrorCode,
  type GoogleSigninButtonProps,
} from "essential-google-signin/web";

// Type-check the installed package with Bundler, Node16 and NodeNext resolution.
export function checkTypes(cause: unknown): GoogleSigninButtonProps {
  void Google.configure({ webClientId: "test.apps.googleusercontent.com" });
  const code =
    getGoogleSigninErrorCode(cause) ?? GoogleSigninErrorCode.SignInFailed;
  const wrapped = new GoogleSigninError(code, "Sign-in failed", cause);
  return {
    onError(error) {
      const typed: GoogleSigninErrorCode = error.code;
      if (typed === wrapped.code) throw error;
      // @ts-expect-error The callback only reports documented codes.
      if (error.code === "UNKNOWN") throw error;
    },
  };
}
