const {
  createRunOncePlugin,
  withAndroidManifest,
  withDangerousMod,
  withInfoPlist,
} = require("expo/config-plugins");
const fs = require("fs");
const { createRequire } = require("node:module");
const path = require("path");

// Expo owns this dependency. It may be installed only under Expo's node_modules.
const requireFromExpo = createRequire(require.resolve("expo/package.json"));
const { mergeContents } = requireFromExpo(
  "@expo/config-plugins/build/utils/generateCode",
);

const pkg = require("../../package.json");

// Namespaced to this module. Earlier versions wrote to
// com.google.android.gms.games.* — those keys belong to Play Games Services and
// collide with any app that also integrates it.
const META_WEB_CLIENT_ID = "com.jossendal.essentialgooglesignin.WEB_CLIENT_ID";
const META_ANDROID_CLIENT_ID =
  "com.jossendal.essentialgooglesignin.ANDROID_CLIENT_ID";

const CLIENT_ID_SUFFIX = ".apps.googleusercontent.com";

const CONFIG_EXAMPLE = `Expected app.json:
{
  "plugins": [
    ["essential-google-signin", {
      "webClientId": "YOUR_WEB_CLIENT_ID${CLIENT_ID_SUFFIX}",
      "iosClientId": "YOUR_IOS_CLIENT_ID${CLIENT_ID_SUFFIX}",
      "androidClientId": "YOUR_ANDROID_CLIENT_ID${CLIENT_ID_SUFFIX}"
    }]
  ]
}`;

/** Whether this project builds for the given platform. Undefined means all. */
function targetsPlatform(config, platform) {
  return !config.platforms || config.platforms.includes(platform);
}

function assertClientId(value, name, { required }) {
  if (value == null || value === "") {
    if (!required) {
      return;
    }
    throw new Error(
      `essential-google-signin: "${name}" is required.\n\n${CONFIG_EXAMPLE}`,
    );
  }

  if (typeof value !== "string") {
    throw new Error(
      `essential-google-signin: "${name}" must be a string, got ${typeof value}.`,
    );
  }

  if (!value.endsWith(CLIENT_ID_SUFFIX)) {
    throw new Error(
      `essential-google-signin: "${name}" does not look like an OAuth client ID — ` +
        `it should end in "${CLIENT_ID_SUFFIX}".\nGot: ${value}`,
    );
  }
}

function validateOptions(config, options) {
  const { androidClientId, iosClientId, webClientId } = options;

  // Required on both platforms: Android signs in against it, and on iOS it
  // becomes the ID token's audience so one backend check covers both.
  assertClientId(webClientId, "webClientId", { required: true });
  assertClientId(iosClientId, "iosClientId", {
    required: targetsPlatform(config, "ios"),
  });
  // Never sent by Credential Manager — the Android OAuth client is matched by
  // package name and signing certificate. Recorded for debugging only.
  assertClientId(androidClientId, "androidClientId", { required: false });

  if (iosClientId && webClientId === iosClientId) {
    throw new Error(
      'essential-google-signin: "webClientId" and "iosClientId" are the same value. ' +
        "They are different OAuth clients — create a Web application client ID in the " +
        "Google Cloud console and use that as webClientId.",
    );
  }

  if (androidClientId && webClientId === androidClientId) {
    throw new Error(
      'essential-google-signin: "webClientId" and "androidClientId" are the same value. ' +
        "They are different OAuth clients — create a Web application client ID in the " +
        "Google Cloud console and use that as webClientId.",
    );
  }
}

/** `1234-abc.apps.googleusercontent.com` -> `com.googleusercontent.apps.1234-abc` */
function reversedClientId(iosClientId) {
  const prefix = iosClientId.slice(0, -CLIENT_ID_SUFFIX.length);
  if (!prefix) {
    throw new Error(
      `essential-google-signin: could not derive a URL scheme from "${iosClientId}".`,
    );
  }
  return `com.googleusercontent.apps.${prefix}`;
}

const withGoogleSignInAndroid = (config, { androidClientId, webClientId }) =>
  withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;

    if (!manifest["uses-permission"]) {
      manifest["uses-permission"] = [];
    }
    const hasInternet = manifest["uses-permission"].some(
      (permission) =>
        permission.$["android:name"] === "android.permission.INTERNET",
    );
    if (!hasInternet) {
      manifest["uses-permission"].push({
        $: { "android:name": "android.permission.INTERNET" },
      });
    }

    const application = manifest.application?.[0];
    if (!application) {
      throw new Error(
        "essential-google-signin: no <application> element in AndroidManifest.xml.",
      );
    }
    if (!application["meta-data"]) {
      application["meta-data"] = [];
    }

    const setMetadata = (name, value) => {
      const existing = application["meta-data"].find(
        (meta) => meta.$["android:name"] === name,
      );
      if (existing) {
        existing.$["android:value"] = value;
      } else {
        application["meta-data"].push({
          $: { "android:name": name, "android:value": value },
        });
      }
    };

    setMetadata(META_WEB_CLIENT_ID, webClientId);
    if (androidClientId) {
      setMetadata(META_ANDROID_CLIENT_ID, androidClientId);
    }

    return config;
  });

const withGoogleSignInIos = (config, { iosClientId, webClientId }) =>
  withInfoPlist(config, (config) => {
    const infoPlist = config.modResults;

    infoPlist.GIDClientID = iosClientId;
    // Read by the native module to build GIDConfiguration(clientID:serverClientID:),
    // which is what makes the iOS ID token's audience the web client ID.
    infoPlist.GIDServerClientID = webClientId;

    const urlScheme = reversedClientId(iosClientId);
    if (!infoPlist.CFBundleURLTypes) {
      infoPlist.CFBundleURLTypes = [];
    }
    const alreadyRegistered = infoPlist.CFBundleURLTypes.some((urlType) =>
      urlType.CFBundleURLSchemes?.includes(urlScheme),
    );
    if (!alreadyRegistered) {
      infoPlist.CFBundleURLTypes.push({ CFBundleURLSchemes: [urlScheme] });
    }

    return config;
  });

/**
 * GoogleSignIn 8.0+ depends on AppCheckCore (Swift), which depends on
 * GoogleUtilities and RecaptchaInterop — Objective-C pods without module maps.
 * Under Expo's default static library setup, Swift can't import them without
 * :modular_headers.
 */
const withModularHeaders = (config) =>
  withDangerousMod(config, [
    "ios",
    (config) => {
      const podfilePath = path.join(
        config.modRequest.platformProjectRoot,
        "Podfile",
      );
      const podfile = fs.readFileSync(podfilePath, "utf8");
      const result = mergeContents({
        tag: "essential-google-signin-modular-headers",
        src: podfile,
        newSrc: `  pod 'GoogleUtilities', :modular_headers => true\n  pod 'RecaptchaInterop', :modular_headers => true`,
        anchor: /use_native_modules!/,
        offset: 1,
        comment: "#",
      });
      if (result.didMerge || result.didClear) {
        fs.writeFileSync(podfilePath, result.contents);
      }
      return config;
    },
  ]);

const withGoogleSignIn = (config, options = {}) => {
  validateOptions(config, options);

  const { androidClientId, iosClientId, webClientId } = options;

  if (targetsPlatform(config, "android")) {
    config = withGoogleSignInAndroid(config, { androidClientId, webClientId });
  }

  if (targetsPlatform(config, "ios") && iosClientId) {
    config = withGoogleSignInIos(config, { iosClientId, webClientId });
    config = withModularHeaders(config);
  }

  // The OAuth callback is handled by EssentialGoogleSigninAppDelegate, an
  // ExpoAppDelegateSubscriber registered through expo-module.config.json. No
  // AppDelegate source patching, so it works on Swift and Objective-C alike.
  return config;
};

module.exports = createRunOncePlugin(withGoogleSignIn, pkg.name, pkg.version);
