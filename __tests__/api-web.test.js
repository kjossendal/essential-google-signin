jest.mock("expo", () => ({
  NativeModule: class NativeModule {},
  registerWebModule: (ModuleClass) => new ModuleClass(),
  requireNativeModule: () => ({}),
  requireNativeView: () => "NativeGoogleSigninButton",
}));

jest.mock("react-native", () => ({
  StyleSheet: { create: (styles) => styles },
}));

const {
  GoogleSigninError,
  GoogleSigninErrorCode,
  getGoogleSigninErrorCode,
  isCancelledError,
} = require("../src/errors");

describe("web API", () => {
  const webModule = require("../src/EssentialGoogleSigninModule.web").default;

  it("preserves the native button constants", () => {
    const {
      GoogleSigninButton,
      Color,
      Size,
    } = require("../src/EssentialGoogleSigninButton.web");
    expect(GoogleSigninButton.Size).toBe(Size);
    expect(GoogleSigninButton.Color).toBe(Color);
  });

  it("rejects the sign-in methods with ERR_NOT_SUPPORTED", async () => {
    for (const call of [
      () => webModule.signIn(),
      () => webModule.signInSilently(),
    ]) {
      await expect(call()).rejects.toMatchObject({
        code: GoogleSigninErrorCode.NotSupported,
      });
    }
  });

  it("is safe to import during server rendering", async () => {
    await expect(webModule.configure()).rejects.toMatchObject({
      code: "ERR_CONFIG",
    });
    await expect(
      webModule.configure({
        webClientId: "test.apps.googleusercontent.com",
      }),
    ).rejects.toMatchObject({ code: "ERR_NO_UI_CONTEXT" });
    await expect(webModule.signOut()).resolves.toBeUndefined();
    await expect(webModule.revokeAccess()).rejects.toMatchObject({
      code: "ERR_NOT_CONFIGURED",
    });
  });

  it("reports no Play Services rather than throwing, so callers can gate on it", async () => {
    await expect(webModule.hasPlayServices()).resolves.toBe(false);
  });

  it("reports nobody signed in rather than throwing", async () => {
    await expect(webModule.getCurrentUser()).resolves.toBeNull();
  });
});

describe("error helpers", () => {
  it("accepts legacy string codes and normalizes undocumented values", () => {
    const known = getGoogleSigninErrorCode({ code: "ERR_TOKEN" });
    expect(new GoogleSigninError(known, "Invalid").code).toBe("ERR_TOKEN");
    const error = new GoogleSigninError("UNRECOGNIZED", "Failed");
    expect(error.code).toBe(GoogleSigninErrorCode.SignInFailed);
    expect(error.message).toBe("Failed");
  });

  it("reads the code off a rejection", () => {
    const error = new GoogleSigninError(
      GoogleSigninErrorCode.Cancelled,
      "cancelled",
    );

    expect(getGoogleSigninErrorCode(error)).toBe("ERR_SIGN_IN_CANCELLED");
    expect(isCancelledError(error)).toBe(true);
  });

  it("recognizes the code on a plain native rejection object", () => {
    expect(isCancelledError({ code: "ERR_SIGN_IN_CANCELLED" })).toBe(true);
    expect(isCancelledError({ code: "ERR_SIGN_IN_FAILED" })).toBe(false);
  });

  it("survives anything a catch block can hand it", () => {
    expect(getGoogleSigninErrorCode(null)).toBeNull();
    expect(getGoogleSigninErrorCode(undefined)).toBeNull();
    expect(getGoogleSigninErrorCode("boom")).toBeNull();
    expect(getGoogleSigninErrorCode(new Error("boom"))).toBeNull();
    expect(getGoogleSigninErrorCode({ code: 42 })).toBeNull();
    expect(isCancelledError(new Error("boom"))).toBe(false);
  });
});

describe("public exports", () => {
  const pkg = require("../src/index");

  it("exports the button helpers", () => {
    expect(pkg.GoogleSigninButton).toBeDefined();
    expect(pkg.Size).toEqual({ Standard: 0, Wide: 1, Icon: 2 });
    expect(pkg.Color).toEqual({ Light: "light", Dark: "dark" });
  });

  it("exports the error codes and helpers", () => {
    expect(pkg.GoogleSigninErrorCode.Cancelled).toBe("ERR_SIGN_IN_CANCELLED");
    expect(typeof pkg.isCancelledError).toBe("function");
    expect(typeof pkg.getGoogleSigninErrorCode).toBe("function");
  });
});
