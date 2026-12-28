# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-27

### Added

- Google Identity Services sign-in for Expo web and standalone React. Import
  `essential-google-signin/web` in React DOM apps to use the browser SDK without
  installing Expo or React Native.
- `GoogleSigninButton` accepts `onSuccess` and `onError` across platforms. Native
  `onPress` retains its original behavior and takes precedence over automatic sign-in.
- Button errors are `GoogleSigninError` instances with a typed `code` and the
  original exception in `cause` when wrapped. Unexpected failures use `ERR_SIGN_IN_FAILED`.
- Browser configuration accepts `webClientId` and an optional server-issued
  `webNonce`. The browser client supports in-memory user lookup, sign-out and
  revocation. Web `signIn()` and `signInSilently()` still reject with
  `ERR_NOT_SUPPORTED`.
- A standalone React example and Chrome tests for both browser entry points.

### Changed

- Expo and React Native are optional npm peers for standalone consumers.
  The native config plugin uses Expo's own copy of `@expo/config-plugins`.
- `GoogleSigninError` still accepts string codes and normalizes unknown values
  to `ERR_SIGN_IN_FAILED`.
- On web, `configure()` now requires a web client ID and loads Google's SDK.
  Without an `onSuccess` callback the web button continues to render nothing.

## [1.0.1] - 2026-12-27

### Fixed

- Importing the package in an Expo web app no longer tries to load the native
  Google button. The button renders `null` on web. Web authentication remains
  unsupported.
- Corrected the documented iOS minimum to 16.4 and clarified session restoration
  on iOS and account selection on Android.

### Changed

- Updated Android Play Services Base to 18.11.1.
- Refreshed development and example dependencies on Expo SDK 57 and added a
  Chrome smoke test for the exported example.

## [1.0.0] - 2026-08-16

A correctness and modernization release. Three of the fixes below change behavior
that previously failed silently, so read the migration notes before upgrading.

**A `npx expo prebuild --clean` is required** — the Android manifest keys and the
iOS Info.plist contents both changed.

### Fixed

- **iOS ID tokens now carry the web client ID as their audience.** `GIDConfiguration`
  was built without a `serverClientID`, so iOS tokens were minted for the iOS client
  ID while Android's were minted for the web client ID. A backend following the
  documented verification example accepted every Android login and rejected every
  iOS one. The config plugin now writes `GIDServerClientID` to `Info.plist` and the
  module passes it through.
- **`signOut()` no longer hangs.** When the credential manager had not been
  initialized, the guard had no `else` branch and the promise was never settled, so
  `await signOut()` deadlocked with no error and no timeout.
- **The config plugin works on Expo SDK 53 and newer.** It patched the AppDelegate by
  matching an Objective-C method signature; SDK 53 moved the template to Swift, so
  the patch silently did nothing and emitted no warning. The OAuth callback is now
  handled by an `ExpoAppDelegateSubscriber` registered through
  `expo-module.config.json`, which works in both languages and needs no source
  patching at all.
- **`TOKEN_ERROR` and `CREDENTIAL_ERROR` can actually reach JavaScript.** Both were
  thrown inside a `try` whose `catch (e: Exception)` re-wrapped everything as
  `SIGN_IN_ERROR`, making two documented error codes unreachable.
- **`emailVerified` reflects the token.** It was hardcoded `true` on iOS, and on
  Android an absent `email_verified` claim could produce a null where the types
  promised a boolean.
- **Module initialization no longer crashes without a foreground activity.** `OnCreate`
  built the credential manager from `requireNotNull(currentActivity)`, which threw
  during construction on a headless or notification cold start. The credential
  manager is now created lazily from the application context.
- Android's `hasPlayServices()` and `configure()` no longer reject with an unmapped
  `IllegalArgumentException` when no activity is present.
- The plugin no longer writes to the `com.google.android.gms.games.*` manifest
  namespace, which belongs to Play Games Services and collided with it.
- **An out-of-date Google Play Services now reports itself.** Credential Manager
  raises `GetCredentialProviderConfigurationException` with the message
  "getCredentialAsync no provider dependencies found", which reads like a missing
  Gradle dependency but actually means Play Services is older than the 23.08.15
  its Google provider requires — the usual state of older emulator images. That is
  now mapped to `ERR_PLAY_SERVICES_UNAVAILABLE` and names the real cause.
- `hasPlayServices()` checks against the version Credential Manager needs rather
  than merely "installed at all", which returned `true` on devices where sign-in
  then failed.

### Changed

- **`signIn()` resolves the user directly** instead of `{ success: true, data }`.
  `success` could only ever be `true`, since failures throw.
- **`signOut()` resolves `undefined`** instead of `{ success: true }`, matching its
  documented signature.
- **`configure()` resolves the real client IDs** — `{ webClientId, androidClientId,
  iosClientId }` — instead of `{ success: true }`, which contradicted its own type.
- **Unified error codes across platforms**, with cancellation given its own code.
  `SIGN_IN_ERROR` is now `ERR_SIGN_IN_FAILED`; user cancellation raises
  `ERR_SIGN_IN_CANCELLED` and a silent-sign-in miss raises `ERR_NO_CREDENTIAL`,
  instead of all three being indistinguishable. See the README for the full table.
- **Android decodes the ID token locally instead of verifying it over the network.**
  `GoogleIdTokenVerifier` called Google's certificate endpoint on every sign-in, so
  sign-in failed offline despite a valid credential. Signature verification belongs
  on the backend, which the README already required.
- `GoogleUserData` is now `GoogleUser`; the old name remains as a deprecated alias.
- Optional profile fields are `null` rather than `""`, so absent is distinguishable
  from blank.
- The nonce is now verified against the returned token's `nonce` claim. It was
  previously generated, sent, and never checked.
- `androidClientId` is optional in the plugin config — Credential Manager never sends
  it; the Android OAuth client is matched by package name and signing certificate.
- The plugin validates client IDs at build time and fails on a value that isn't an
  `*.apps.googleusercontent.com` client ID, or when `webClientId` duplicates the iOS
  or Android client ID — the usual cause of `BAD_AUTHENTICATION`.
- The plugin is wrapped in `createRunOncePlugin`, so a duplicate entry no longer
  applies its mods twice.
- The button component imports `requireNativeView` from `expo` instead of reaching
  into `expo-modules-core`, which was never a declared dependency.
- Web: `hasPlayServices()` resolves `false` and `getCurrentUser()` resolves `null`
  rather than throwing, so callers can gate on them without a `try`/`catch`.
- `GoogleSignIn` is pinned to `~> 9.0`. It was unconstrained, so a future major could
  have broken consumers' builds without a release here.

### Added

- `signInSilently()` — signs a returning user back in with no UI and refreshes their
  ID token. Android filters to already-authorized accounts; iOS restores the SDK's
  persisted session.
- `getCurrentUser()` — the signed-in user, or `null`.
- `revokeAccess()` — iOS only; rejects with `ERR_NOT_SUPPORTED` on Android, where the
  ID-token flow holds no on-device grant to revoke.
- `signIn({ nonce })` — supply a server-generated nonce, checked against the token's
  claim before the promise resolves.
- `GoogleSigninErrorCode`, `getGoogleSigninErrorCode()` and `isCancelledError()` for
  handling rejections without string literals.

### Removed

- `google-api-client`, `google-http-client-gson` and `google-oauth-client-jetty` —
  three transitive dependency trees, including a Jetty HTTP server meant for desktop
  OAuth loopback flows, all present only to verify a JWT that is now decoded locally.
- `com.google.android.gms:play-services-auth` — the deprecated legacy sign-in library.
  `SignInButton` and `GoogleApiAvailability` both live in `play-services-base`.
- The explicit `kotlinx-coroutines` dependencies, which expo-modules-core already
  exposes.
- `ios/.xcode.env` and `ios/.xcode.env.local`, machine-local files that were committed
  and published.

### Updated

- Expo SDK 54+ supported, developed and tested against SDK 57.
- `androidx.credentials` 1.5.0 → 1.6.0, `googleid` 1.1.1 → 1.2.0,
  `play-services-base` 18.3.0 → 18.10.0, compile/target SDK 35 → 36.
- iOS deployment target 14.0 → 15.1.

### Packaging

- The published tarball is now an explicit `files` allowlist. `README.LOCAL.md` — the
  internal release runbook — and `ios/.xcode.env.local` were both being published.

## [0.5.1] - 2026-06-21

### Fixed

- Update README.md

## [0.5.0] - 2026-06-21

### Fixed

- iOS builds with GoogleSignIn 8.0+ now work under Expo's default static library configuration (`no use_frameworks!`). GoogleSignIn 8.0 introduced `AppCheckCore` (Swift) as a required dependency, which pulls in `GoogleUtilities` and `RecaptchaInterop` — Objective-C pods that ship without module maps. The config plugin now automatically injects `:modular_headers => true` for both pods into the Podfile via `withDangerousMod`.

### Changed

- Config plugin now patches the Podfile automatically on `expo prebuild`. Bare workflow users can add the two pod declarations manually (see README).

## [0.2.0] - 2025-01-27

### Fixed

- Added `app.plugin.js` in package root for proper Expo plugin discovery
- Fixed plugin parameter destructuring error with better validation
- Added helpful error messages when plugin configuration is missing
- Fixed iOS main thread warning by using `DispatchQueue.main.async`
- Fixed iOS `signOut()` method (was incorrectly async, now synchronous)
- Removed unnecessary `webClientId` from iOS (only used on Android)

### Changed

- Improved plugin error messages with configuration examples
- Bumped iOS minimum version to 14.0 (from 13.0)
- Bumped Swift version to 5.9 (from 5.4)
- Bumped Android target SDK to 35 (from 34)
- Bumped Android min SDK to 24 (from 21)

### Removed

- Removed unused view components (EssentialGoogleSigninView)
- Removed example/boilerplate code (PI constant, hello function, etc.)
- Removed empty AndroidManifest.xml
- Cleaned up all commented code

## [0.1.0] - 2025-01-27

### Added

- Initial release of essential-google-signin
- Native Google Sign-In for Android using Credential Manager API
- Native Google Sign-In for iOS using GoogleSignIn SDK
- Expo config plugin for automatic native configuration
- TypeScript support with full type definitions
- Functions: `configure()`, `signIn()`, `signOut()`, `hasPlayServices()`
- Support for Android 7.0+ (API 24)
- Support for iOS 14.0+

[0.1.0]: https://github.com/kjossendal/essential-google-signin/releases/tag/v0.1.0
