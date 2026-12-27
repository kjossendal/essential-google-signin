# Development plan

## 1.0.1 — Maintenance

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

## 1.1.0 — Expo web authentication

Target Expo web first. A standalone browser package would require separate entry
points and compatibility tests outside Metro.

1. **Decide the API.** Prototype a Google-rendered button with success and error
   callbacks. Preserve native `onPress` behavior and prevent duplicate sign-in attempts.
   Keep imperative `signIn()` and `signInSilently()` unsupported on web unless their
   contracts can be met. Evaluate One Tap separately, since Google can suppress its
   prompt and automatic selection can show UI.
2. **Configure the browser.** Accept a public web client ID at runtime. Document
   authorized JavaScript origins and content security policy. Load Google Identity
   Services once on the client, support server rendering, and handle blocked scripts,
   retries and component remounts. Keep client secrets on the server.
3. **Handle credentials.** Map the ID token to the shared `GoogleUser` shape, define
   how a server-issued nonce reaches the button before rendering, and test missing
   and mismatched nonces. Verify tokens and nonces on the backend. Define session
   expiry, local sign-out, automatic selection and revocation separately.
4. **Validate.** Add mocked SDK tests and a browser example. Test registered origins
   in Chrome, Safari and Firefox with restricted cookies, FedCM where available,
   blocked popups and dismissed prompts. Re-run both native builds and verify that
   existing native callers require no changes before publishing a minor version.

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
