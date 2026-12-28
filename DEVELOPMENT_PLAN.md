# Development plan

## 1.0.1 — Maintenance (released)

Keep the native sign-in API and the existing peer dependency ranges. Web authentication
remains unsupported.

- Refresh both lockfiles on Expo SDK 57 and React Native 0.86.3. Keep the supported
  `expo-module-scripts` release pinned while the newer internal build is deprecated.
- Update Play Services Base. Keep Google ID 1.2.0, Credential Manager 1.6 and
  GoogleSignIn 9.x for this patch.
- Split out the web button so importing the public entry point never looks up a native
  view on web. Preserve the button constants and all existing web error codes.
- Document the iOS deployment target, restoration after a cold start and the Android
  account chooser. Handle cancellation in the example.
- Test the exported example in Chrome in CI. Keep the iOS runner configurable through
  the GitHub Actions repository variable `MACOS_XCODE_VERSION`, defaulting to `macos-26`.

### Release checks

1. Run `npm ci`, `npm run build`, `npm run lint`, `npm test` and `npm audit --omit=dev`
   in the root. Review full audits in both directories. Track compatible fixes for
   `parse5` in Jest's jsdom environment and `minimatch` in Expo's build tools.
2. In `example/`, install with `npm ci`, configure the client IDs listed in
   `.env.dummy` and run `npx expo install --check`, `npx tsc --noEmit` and
   `npm run test:web` with Chrome installed. Confirm the example loads and displays
   the native-only message with no sign-in control.
3. Prebuild the example and check both native configurations. Compile the Android
   module and iOS simulator app. With registered clients, test sign-in, cancellation,
   nonce round-trip, sign-out and cold start on each platform. Include an Android
   device with multiple authorized accounts.
4. Inspect `npm pack --dry-run` for both button variants and shared constants. Exclude
   the example, development plan and local environment files.

## 1.1.0 — Expo web and standalone React (release candidate)

The Expo entry point and the standalone `essential-google-signin/web` entry point
share the same Google Identity Services client and button implementation. Each
app should use just one entry point per page.

### Manual sign-in results

Both examples passed the Google sign-in happy path on 2026-12-27.

- [x] Standalone React (`example-web/`) using `essential-google-signin/web`
- [x] Expo web (`example/`) using `essential-google-signin`

| Browser | Dismissal | Sign-out | Access revocation |
| --- | --- | --- | --- |
| Chrome | Passed | Passed | Passed |
| Firefox | Passed | Passed | Passed |
| Safari | Passed | Passed | Passed |

#### Native device checks

- [x] iPhone 18, v1.1.0 release build. Both the callback and manual `onPress`
  buttons passed sign-in and cancellation. The in-app checks, rapid double tap,
  sign-out, cold-start session restoration, nonce round-trip and revocation passed.
- [x] OnePlus CPH2417 (Android 15), v1.1.0 release build. Both the callback
  and manual `onPress` buttons passed sign-in and cancellation. The in-app checks,
  rapid double tap, sign-out, relaunch and nonce round-trip passed.
  `revokeAccess()` returned `ERR_NOT_SUPPORTED` as expected.

### Release checks

- [x] Clean Node 24 build, lint and all 62 unit tests. Both browser examples
  passed the offline Chrome tests.
- [x] Install the tarball without Expo or React Native. Verify Bundler, Node16
  and NodeNext type resolution, React server rendering and browser hydration.
- [x] Prebuild both native projects from the tarball with isolated Expo dependencies.
  Check the Android manifest, iOS Info.plist and Podfile.
- [x] Load both Google buttons in Chrome with third-party cookies restricted.
  Simulated blocked popups left both buttons visible with no uncaught errors.
- [x] Verify the public npm dry run, tarball checksum, README, changelog,
  browser ESM bundle and TypeScript declarations.
- [ ] Exercise FedCM explicitly where supported and complete a sign-in under
  restrictive browser settings.
- [ ] Verify a real ID token and a single-use server-issued nonce with a test backend.

The package runtime and standalone example audits were clean. Track compatible
updates for `parse5`, `glob` and `minimatch` in the development tools and Expo
example. The npm audit dry run found no compatible automatic fixes.

One Tap and imperative browser sign-in remain out of scope for this version.

References include Google's [integration guide](https://developers.google.com/identity/gsi/web/guides/integrate)
and [JavaScript API](https://developers.google.com/identity/gsi/web/reference/js-reference).

## 1.2.0 — Native SDK compatibility

- Test Expo SDK 58 alongside the existing baseline. Check plugin output, autolinking,
  native builds and the minimum supported Expo and iOS versions.
- Revisit Google ID 1.2.1 when the supported Kotlin compilers can read 2.4 metadata.
  The SDK 57 example fails to compile against that release.
- Evaluate GoogleSignIn 10.1 and [Swift Package Manager migration](https://github.com/google/GoogleSignIn-iOS/blob/main/MIGRATING_FROM_COCOAPODS.md).
  Verify Expo prebuild, dependency resolution, callback routing and compatibility
  with apps already using Google libraries. Avoid linking GoogleSignIn twice.
- Verify sign-in and restoration with a real account before changing the default
  integration. If the migration requires dropping supported configurations, schedule
  that change for a major release and document the upgrade path.
