const FAKE_PODFILE = `platform :ios, '16.4'\n\n  use_native_modules!\n\nend\n`;

// Only the two calls the plugin makes are stubbed — @expo/config-plugins reads
// fs.promises at import time and needs the rest of the module intact.
jest.mock("fs", () => ({
  ...jest.requireActual("fs"),
  readFileSync: jest.fn(() => FAKE_PODFILE),
  writeFileSync: jest.fn(),
}));

jest.mock("@expo/config-plugins/build/utils/generateCode", () => ({
  mergeContents: jest.fn(({ src, newSrc }) => ({
    contents: src + newSrc,
    didMerge: true,
    didClear: false,
  })),
}));

// The mods are stubbed, but createRunOncePlugin is the real implementation so
// the run-once behavior is actually exercised.
jest.mock("@expo/config-plugins", () => {
  const actual = jest.requireActual("@expo/config-plugins");
  return {
    createRunOncePlugin: actual.createRunOncePlugin,
    withAndroidManifest: (config, action) => {
      const modResults = config.__manifest ?? { manifest: { application: [{}] } };
      const next = action({ ...config, modResults });
      return { ...config, __manifest: next.modResults };
    },
    withInfoPlist: (config, action) => {
      const modResults = config.__plist ?? {};
      const next = action({ ...config, modResults });
      return { ...config, __plist: next.modResults };
    },
    withDangerousMod: (config, [, action]) => {
      action({ ...config, modRequest: { platformProjectRoot: "/fake/ios" } });
      return config;
    },
  };
});

const withGoogleSignIn = require("../src/plugin/withGoogleSigning");

const VALID = {
  webClientId: "web-id.apps.googleusercontent.com",
  iosClientId: "1234567890-abc.apps.googleusercontent.com",
  androidClientId: "android-id.apps.googleusercontent.com",
};

const WEB_CLIENT_META = "com.jossendal.essentialgooglesignin.WEB_CLIENT_ID";
const ANDROID_CLIENT_META =
  "com.jossendal.essentialgooglesignin.ANDROID_CLIENT_ID";

const baseConfig = (overrides = {}) => ({
  name: "test-app",
  slug: "test-app",
  ios: { bundleIdentifier: "com.example.app" },
  ...overrides,
});

const metadata = (config) =>
  config.__manifest.manifest.application[0]["meta-data"] ?? [];

const metaValue = (config, name) =>
  metadata(config).find((entry) => entry.$["android:name"] === name)?.$[
    "android:value"
  ];

describe("option validation", () => {
  it("requires webClientId", () => {
    expect(() =>
      withGoogleSignIn(baseConfig(), { iosClientId: VALID.iosClientId }),
    ).toThrow(/"webClientId" is required/);
  });

  it("requires iosClientId when the project targets iOS", () => {
    expect(() =>
      withGoogleSignIn(baseConfig(), { webClientId: VALID.webClientId }),
    ).toThrow(/"iosClientId" is required/);
  });

  it("does not require iosClientId for an Android-only project", () => {
    const config = withGoogleSignIn(baseConfig({ platforms: ["android"] }), {
      webClientId: VALID.webClientId,
    });

    expect(metaValue(config, WEB_CLIENT_META)).toBe(VALID.webClientId);
    expect(config.__plist).toBeUndefined();
  });

  it("does not require androidClientId — Credential Manager never sends it", () => {
    const config = withGoogleSignIn(baseConfig(), {
      webClientId: VALID.webClientId,
      iosClientId: VALID.iosClientId,
    });

    expect(metaValue(config, WEB_CLIENT_META)).toBe(VALID.webClientId);
    expect(metaValue(config, ANDROID_CLIENT_META)).toBeUndefined();
  });

  it("rejects a client ID that is not an OAuth client ID", () => {
    expect(() =>
      withGoogleSignIn(baseConfig(), {
        ...VALID,
        webClientId: "not-a-client-id",
      }),
    ).toThrow(/does not look like an OAuth client ID/);
  });

  it("catches webClientId being set to the iOS client ID", () => {
    expect(() =>
      withGoogleSignIn(baseConfig(), {
        ...VALID,
        webClientId: VALID.iosClientId,
      }),
    ).toThrow(/"webClientId" and "iosClientId" are the same value/);
  });

  it("catches webClientId being set to the Android client ID", () => {
    expect(() =>
      withGoogleSignIn(baseConfig(), {
        ...VALID,
        webClientId: VALID.androidClientId,
      }),
    ).toThrow(/"webClientId" and "androidClientId" are the same value/);
  });
});

describe("android", () => {
  it("writes the client IDs under this module's own namespace", () => {
    const config = withGoogleSignIn(baseConfig(), VALID);

    expect(metaValue(config, WEB_CLIENT_META)).toBe(VALID.webClientId);
    expect(metaValue(config, ANDROID_CLIENT_META)).toBe(VALID.androidClientId);
  });

  it("no longer writes to the Play Games namespace", () => {
    const config = withGoogleSignIn(baseConfig(), VALID);
    const names = metadata(config).map((entry) => entry.$["android:name"]);

    expect(names).not.toContain("com.google.android.gms.games.WEB_CLIENT_ID");
    expect(names).not.toContain(
      "com.google.android.gms.games.ANDROID_CLIENT_ID",
    );
  });

  it("adds the internet permission once", () => {
    const config = withGoogleSignIn(baseConfig(), VALID);
    const permissions = config.__manifest.manifest["uses-permission"];

    expect(
      permissions.filter(
        (entry) => entry.$["android:name"] === "android.permission.INTERNET",
      ),
    ).toHaveLength(1);
  });

  it("updates existing metadata instead of duplicating it", () => {
    const withStale = {
      ...baseConfig(),
      __manifest: {
        manifest: {
          application: [
            {
              "meta-data": [
                {
                  $: {
                    "android:name": WEB_CLIENT_META,
                    "android:value": "stale.apps.googleusercontent.com",
                  },
                },
              ],
            },
          ],
        },
      },
    };

    const config = withGoogleSignIn(withStale, VALID);

    expect(
      metadata(config).filter(
        (entry) => entry.$["android:name"] === WEB_CLIENT_META,
      ),
    ).toHaveLength(1);
    expect(metaValue(config, WEB_CLIENT_META)).toBe(VALID.webClientId);
  });
});

describe("ios", () => {
  it("writes both client IDs to Info.plist", () => {
    const config = withGoogleSignIn(baseConfig(), VALID);

    expect(config.__plist.GIDClientID).toBe(VALID.iosClientId);
    // Without this the ID token's audience is the iOS client ID and a backend
    // verifying against the web client ID rejects every iOS login.
    expect(config.__plist.GIDServerClientID).toBe(VALID.webClientId);
  });

  it("registers the reversed client ID as a URL scheme", () => {
    const config = withGoogleSignIn(baseConfig(), VALID);

    expect(config.__plist.CFBundleURLTypes).toEqual([
      { CFBundleURLSchemes: ["com.googleusercontent.apps.1234567890-abc"] },
    ]);
  });

  it("does not add the URL scheme twice", () => {
    const withScheme = {
      ...baseConfig(),
      __plist: {
        CFBundleURLTypes: [
          { CFBundleURLSchemes: ["com.googleusercontent.apps.1234567890-abc"] },
        ],
      },
    };

    const config = withGoogleSignIn(withScheme, VALID);

    expect(config.__plist.CFBundleURLTypes).toHaveLength(1);
  });

  it("patches the Podfile for GoogleSignIn's module-map-less dependencies", () => {
    const fs = require("fs");
    const {
      mergeContents,
    } = require("@expo/config-plugins/build/utils/generateCode");

    withGoogleSignIn(baseConfig(), VALID);

    expect(mergeContents).toHaveBeenCalledWith(
      expect.objectContaining({
        tag: "essential-google-signin-modular-headers",
        anchor: /use_native_modules!/,
        newSrc: expect.stringContaining("GoogleUtilities"),
      }),
    );
    expect(fs.writeFileSync).toHaveBeenCalledWith(
      "/fake/ios/Podfile",
      expect.any(String),
    );
  });

  it("does not patch the AppDelegate — an ExpoAppDelegateSubscriber handles the callback", () => {
    const plugin = require("../src/plugin/withGoogleSigning");

    expect(plugin.toString()).not.toContain("withAppDelegate");
    expect(
      require("../expo-module.config.json").apple.appDelegateSubscribers,
    ).toContain("EssentialGoogleSigninAppDelegate");
  });
});

describe("run-once", () => {
  it("applies its mods only once per config", () => {
    const once = withGoogleSignIn(baseConfig(), VALID);
    const twice = withGoogleSignIn(once, VALID);

    expect(metadata(twice)).toHaveLength(metadata(once).length);
    expect(twice.__plist.CFBundleURLTypes).toHaveLength(1);
  });
});
