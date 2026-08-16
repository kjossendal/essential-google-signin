import { ExpoConfig } from "expo/config";

export default function config({ config }: { config: ExpoConfig }): ExpoConfig {
  return {
    ...config,
    name: "essential-google-signin",
    android: {
      package: "com.jossendal.essentialgooglesignin",
    },
    ios: {
      bundleIdentifier: "com.jossendal.essentialgooglesignin",
    },
    // The config plugin is exercised by the example app, which passes it real
    // client IDs. Applying it here with no options would fail validation.
  };
}
