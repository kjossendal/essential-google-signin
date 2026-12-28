const clientId = "test.apps.googleusercontent.com";
const options = { webClientId: clientId };

function token(extra = {}) {
  const claims = {
    sub: "123",
    iss: "https://accounts.google.com",
    aud: clientId,
    exp: Math.floor(Date.now() / 1000) + 60,
    email: "test@example.com",
    email_verified: true,
    name: "Björk 李",
    ...extra,
  };
  return (
    "header." +
    Buffer.from(JSON.stringify(claims)).toString("base64url") +
    ".signature"
  );
}

let sdk, client, mountButton, callback;
beforeEach(() => {
  jest.resetModules();
  ({ client, mountButton } = require("../src/web/client"));
  sdk = {
    initialize: jest.fn((config) => {
      callback = config.callback;
    }),
    renderButton: jest.fn(),
    disableAutoSelect: jest.fn(),
    revoke: jest.fn(),
  };
  global.window = { google: { accounts: { id: sdk } } };
  global.document = {};
});

afterEach(() => {
  delete global.window;
  delete global.document;
  jest.useRealTimers();
});

function button() {
  const success = jest.fn();
  const error = jest.fn();
  const element = { replaceChildren: jest.fn() };
  const unmount = mountButton(element, {}, success, error);
  const state = () =>
    sdk.renderButton.mock.calls.filter(([node]) => node === element).at(-1)[1]
      .state;
  return {
    success,
    error,
    state,
    unmount,
    respond: (credential) => callback({ state: state(), credential }),
  };
}

test("shares initialization across concurrent calls and rejects conflicting settings", async () => {
  await expect(client.configure({ webClientId: "bad" })).rejects.toMatchObject({
    code: "ERR_CONFIG",
  });
  const before = button();
  const calls = [client.configure(options), client.configure(options)];
  await expect(
    client.configure({ ...options, webNonce: "other" })
  ).rejects.toMatchObject({ code: "ERR_CONFIG" });
  const result = await Promise.all(calls);
  expect(result[0]).toEqual({
    webClientId: clientId,
    androidClientId: null,
    iosClientId: null,
  });
  expect(sdk.initialize).toHaveBeenCalledTimes(1);
  expect(sdk.renderButton).toHaveBeenCalledTimes(1);
  before.unmount();
});

test("routes credentials to the mounted button, decodes Unicode, and drops stale callbacks", async () => {
  jest.useFakeTimers();
  await client.configure(options);
  const first = button();
  const second = button();
  const idToken = token();
  first.unmount();
  first.respond(idToken);
  expect(first.success).not.toHaveBeenCalled();
  expect(await client.getCurrentUser()).toBeNull();
  second.respond(idToken);
  expect(second.success).toHaveBeenCalledWith({
    id: "123",
    email: "test@example.com",
    emailVerified: true,
    name: "Björk 李",
    givenName: null,
    familyName: null,
    locale: null,
    pictureUrl: null,
    idToken,
  });
  const cached = await client.getCurrentUser();
  cached.name = "changed";
  expect((await client.getCurrentUser()).name).toBe("Björk 李");
  jest.advanceTimersByTime(61000);
  expect(await client.getCurrentUser()).toBeNull();
});

test.each([
  ["malformed", "invalid"],
  ["bad payload", "abc.abcd.abc"],
  ["missing sub", token({ sub: null })],
  ["expired", token({ exp: 0 })],
  ["wrong audience", token({ aud: "other" })],
  ["wrong issuer", token({ iss: "other" })],
])("rejects %s credentials without caching them", async (_, credential) => {
  await client.configure(options);
  const view = button();
  view.respond(credential);
  const [error] = view.error.mock.calls[0];
  expect(error).toBeInstanceOf(require("../src/errors").GoogleSigninError);
  expect(error.code).toBe("ERR_TOKEN");
  expect(view.success).not.toHaveBeenCalled();
  expect(await client.getCurrentUser()).toBeNull();
});

test("keeps the original decoder error on invalid JSON", async () => {
  await client.configure(options);
  const view = button();
  view.respond("header.bm90LWpzb24.signature");
  const [error] = view.error.mock.calls[0];
  expect(error.code).toBe("ERR_TOKEN");
  expect(error.cause).toBeInstanceOf(SyntaxError);
});

test("supplied nonce is checked and accepted only once", async () => {
  await client.configure({ ...options, webNonce: "challenge" });
  expect(sdk.initialize).toHaveBeenCalledWith(
    expect.objectContaining({ nonce: "challenge" })
  );
  const view = button();
  view.respond(token());
  view.respond(token({ nonce: "mismatch" }));
  expect(view.error).toHaveBeenCalledTimes(2);
  view.respond(token({ nonce: "challenge" }));
  view.respond(token({ nonce: "challenge" }));
  expect(view.success).toHaveBeenCalledTimes(1);
  await client.signOut();
  expect(view.error).toHaveBeenLastCalledWith(
    expect.objectContaining({ code: "ERR_CONFIG" })
  );
});

test("sign-out invalidates in-flight results and permits a fresh sign-in", async () => {
  await client.configure(options);
  const view = button();
  const old = view.state();
  await client.signOut();
  expect(sdk.disableAutoSelect).toHaveBeenCalledTimes(1);
  callback({ state: old, credential: token() });
  expect(await client.getCurrentUser()).toBeNull();
  view.respond(token());
  expect(view.success).toHaveBeenCalledTimes(1);
});

test("revocation uses the current subject and clears only after confirmation", async () => {
  await client.configure(options);
  await expect(client.revokeAccess()).rejects.toMatchObject({
    code: "ERR_NO_CREDENTIAL",
  });
  const view = button();
  view.respond(token());
  sdk.revoke.mockImplementationOnce((id, done) => done({ successful: false }));
  await expect(client.revokeAccess()).rejects.toMatchObject({
    code: "ERR_SIGN_OUT_FAILED",
  });
  expect((await client.getCurrentUser()).id).toBe("123");
  sdk.revoke.mockImplementationOnce((id, done) => done({ successful: true }));
  await client.revokeAccess();
  expect(sdk.revoke).toHaveBeenCalledWith("123", expect.any(Function));
  expect(await client.getCurrentUser()).toBeNull();
});

test("an unresponsive SDK times out and a retry can load again", async () => {
  jest.useFakeTimers();
  delete global.window.google;
  const script = {
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    remove: jest.fn(),
  };
  global.document = {
    head: { appendChild: jest.fn() },
    querySelector: () => null,
    createElement: () => script,
  };
  const pending = client.configure(options);
  jest.advanceTimersByTime(15000);
  await expect(pending).rejects.toMatchObject({ code: "ERR_SIGN_IN_FAILED" });
  expect(script.remove).toHaveBeenCalled();
  global.window.google = { accounts: { id: sdk } };
  await client.configure(options);
  expect(sdk.initialize).toHaveBeenCalledTimes(1);
});

test.each(["error", "timeout"])(
  "retries a host script after %s without removing it",
  async (failure) => {
    jest.useFakeTimers();
    delete global.window.google;
    const host = new EventTarget();
    host.remove = jest.fn();
    const replacement = new EventTarget();
    const appendChild = jest.fn();
    global.document = {
      head: { appendChild },
      querySelector: () => host,
      createElement: () => replacement,
    };
    const pending = client.configure(options);
    if (failure === "timeout") jest.advanceTimersByTime(15000);
    else host.dispatchEvent(new Event("error"));
    await expect(pending).rejects.toMatchObject({ code: "ERR_SIGN_IN_FAILED" });
    expect(host.remove).not.toHaveBeenCalled();

    const retries = [client.configure(options), client.configure(options)];
    expect(appendChild).toHaveBeenCalledTimes(1);
    expect(appendChild).toHaveBeenCalledWith(replacement);
    expect(replacement.src).toBe("https://accounts.google.com/gsi/client");
    global.window.google = { accounts: { id: sdk } };
    replacement.dispatchEvent(new Event("load"));
    await Promise.all(retries);
    expect(sdk.initialize).toHaveBeenCalledTimes(1);
  }
);

test("a failed redraw cannot turn a successful login into an error", async () => {
  await client.configure(options);
  const view = button();
  const stale = view.state();
  const cause = new Error("redraw failed");
  sdk.renderButton.mockImplementationOnce(() => {
    throw cause;
  });
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  try {
    view.respond(token());
    callback({ state: stale, credential: token({ sub: "stale" }) });
    expect(view.success).toHaveBeenCalledTimes(1);
    expect(view.error).not.toHaveBeenCalled();
    expect((await client.getCurrentUser()).id).toBe("123");
    expect(warn).toHaveBeenCalledWith(expect.any(String), cause);
  } finally {
    warn.mockRestore();
  }
  await client.signOut();
  view.respond(token());
  expect(view.success).toHaveBeenCalledTimes(2);
});

test("success can sign out immediately without refreshing buttons twice", async () => {
  await client.configure(options);
  const view = button();
  view.success.mockImplementation(() => client.signOut());
  view.respond(token());
  expect(await client.getCurrentUser()).toBeNull();
  expect(sdk.renderButton).toHaveBeenCalledTimes(2);
});

test.each(["signOut", "revokeAccess"])(
  "%s clears the user even when SDK cleanup throws",
  async (method) => {
    await client.configure(options);
    const view = button();
    view.respond(token());
    const cause = new Error("SDK cleanup failed");
    sdk.disableAutoSelect.mockImplementationOnce(() => {
      throw cause;
    });
    sdk.revoke.mockImplementationOnce((id, done) => done({ successful: true }));
    await expect(client[method]()).rejects.toMatchObject({
      code: "ERR_SIGN_OUT_FAILED",
      cause,
    });
    expect(await client.getCurrentUser()).toBeNull();
    view.respond(token({ sub: "next" }));
    expect((await client.getCurrentUser()).id).toBe("next");
  }
);

test("a stale response cannot replace a newer sign-in on another button", async () => {
  await client.configure(options);
  const first = button();
  const second = button();
  const staleState = first.state();
  second.respond(token({ sub: "new" }));
  callback({ state: staleState, credential: token({ sub: "old" }) });
  expect(first.success).not.toHaveBeenCalled();
  expect((await client.getCurrentUser()).id).toBe("new");
  first.respond(token({ sub: "another" }));
  expect(first.success).toHaveBeenCalledTimes(1);
});

test("a late revocation callback does not sign out a new account", async () => {
  await client.configure(options);
  const view = button();
  view.respond(token());
  const pending = client.revokeAccess();
  view.respond(token({ sub: "456" }));
  sdk.revoke.mock.calls[0][1]({ successful: true });
  await pending;
  expect((await client.getCurrentUser()).id).toBe("456");
});

test("revocation timeout preserves the local user", async () => {
  jest.useFakeTimers();
  await client.configure(options);
  button().respond(token());
  const pending = client.revokeAccess();
  jest.advanceTimersByTime(15000);
  await expect(pending).rejects.toMatchObject({ code: "ERR_SIGN_OUT_FAILED" });
  expect((await client.getCurrentUser()).id).toBe("123");
});

test("reports a render error and removes its callback", async () => {
  await client.configure(options);
  const cause = new Error("blocked");
  sdk.renderButton.mockImplementationOnce(() => {
    throw cause;
  });
  const view = button();
  const [error] = view.error.mock.calls[0];
  expect(error).toBeInstanceOf(require("../src/errors").GoogleSigninError);
  expect(error.code).toBe("ERR_SIGN_IN_FAILED");
  expect(error.cause).toBe(cause);
  view.respond(token());
  expect(await client.getCurrentUser()).toBeNull();
});
