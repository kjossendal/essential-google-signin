jest.mock("expo", () => ({
  requireNativeModule: () => ({ signIn: jest.fn() }),
  requireNativeView: () => "NativeGoogleSigninButton",
}));

jest.mock("react", () => ({
  ...jest.requireActual("react"),
  useRef: (current) => ({ current }),
}));

jest.mock("react-native", () => ({
  StyleSheet: { create: (styles) => styles },
}));

const { GoogleSigninButton } = require("../src/EssentialGoogleSigninButton");
const signin = require("../src/EssentialGoogleSigninModule").default;
const { GoogleSigninError, isCancelledError } = require("../src/errors");

beforeEach(() => signin.signIn.mockReset());

test("preserves manual onPress and keeps callback props off the native view", () => {
  const onPress = jest.fn();
  const { props } = GoogleSigninButton({
    onPress,
    onSuccess: jest.fn(),
    onError: jest.fn(),
  });
  props.onButtonPress();
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(signin.signIn).not.toHaveBeenCalled();
  expect(props).not.toHaveProperty("onSuccess");
  expect(props).not.toHaveProperty("onError");
});

test("automatically signs in once even if tapped twice", async () => {
  const onSuccess = jest.fn();
  const user = { id: "1" };
  signin.signIn.mockResolvedValue(user);
  const { props } = GoogleSigninButton({ onSuccess });
  await Promise.all([props.onButtonPress(), props.onButtonPress()]);
  expect(signin.signIn).toHaveBeenCalledTimes(1);
  expect(onSuccess).toHaveBeenCalledWith(user);
});

test("forwards cancellation and lets the next press retry", async () => {
  const error = { code: "ERR_SIGN_IN_CANCELLED", message: "Dismissed" };
  const onError = jest.fn();
  const onSuccess = jest.fn();
  signin.signIn.mockRejectedValueOnce(error).mockResolvedValueOnce({ id: "1" });
  const { props } = GoogleSigninButton({ onSuccess, onError });
  await props.onButtonPress();
  const [reported] = onError.mock.calls[0];
  expect(reported).toBeInstanceOf(GoogleSigninError);
  expect(isCancelledError(reported)).toBe(true);
  expect(reported.message).toBe("Dismissed");
  expect(reported.cause).toBe(error);
  await props.onButtonPress();
  expect(onSuccess).toHaveBeenCalledTimes(1);
});

test.each([
  [{ code: "ERR_CONFIG", message: "Setup" }, "ERR_CONFIG", "Setup"],
  [{ code: "OTHER", message: "Unexpected" }, "ERR_SIGN_IN_FAILED", "Unexpected"],
  [new Error("Bridge failed"), "ERR_SIGN_IN_FAILED", "Bridge failed"],
  ["Offline", "ERR_SIGN_IN_FAILED", "Offline"],
  [null, "ERR_SIGN_IN_FAILED", "Google sign-in failed."],
])("normalizes native rejection %p", async (cause, code, message) => {
  signin.signIn.mockRejectedValueOnce(cause);
  const onError = jest.fn();
  const { props } = GoogleSigninButton({ onSuccess: jest.fn(), onError });
  await props.onButtonPress();
  const [error] = onError.mock.calls[0];
  expect(error).toBeInstanceOf(GoogleSigninError);
  expect(error).toMatchObject({ code, message });
  expect(error.cause).toBe(cause);
});

test("reports synchronous SDK errors without wrapping a GoogleSigninError twice", async () => {
  const failure = new GoogleSigninError("ERR_NOT_CONFIGURED", "Not ready");
  signin.signIn.mockImplementationOnce(() => {
    throw failure;
  });
  const onError = jest.fn();
  const { props } = GoogleSigninButton({ onSuccess: jest.fn(), onError });
  await props.onButtonPress();
  expect(onError.mock.calls[0][0]).toBe(failure);
});

test("does not classify application callback exceptions as sign-in failures", async () => {
  signin.signIn.mockResolvedValue({ id: "1" });
  const onError = jest.fn();
  const onSuccess = jest.fn().mockRejectedValueOnce(new Error("App failed"));
  const { props } = GoogleSigninButton({ onSuccess, onError });
  await expect(props.onButtonPress()).rejects.toThrow("App failed");
  expect(onError).not.toHaveBeenCalled();
  await props.onButtonPress();
  expect(onSuccess).toHaveBeenCalledTimes(2);
});
