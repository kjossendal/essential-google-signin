# essential-google-signin

Google Sign-In for Android, iOS, Expo web and standalone React apps. All platforms return
a `GoogleUser` with an ID token whose audience is your **web client ID**.

| App | Import from | Setup |
| --- | --- | --- |
| React DOM (Vite, Next.js) | `essential-google-signin/web` | [Web](#web) |
| Expo web | `essential-google-signin` | [Web](#web) |
| Expo Android and iOS | `essential-google-signin` | [Native configuration](#native-configuration) |

## Features

- Android Credential Manager (the modern replacement for `GoogleSignInClient`)
- Official GoogleSignIn SDK on iOS
- Session restore on iOS and returning-account sign-in on Android
- One set of error codes across platforms, including a distinct code for user cancellation
- Automatic native configuration through an Expo config plugin — no AppDelegate edits
- Fully typed, no runtime dependencies
- Official Google Identity Services button for browsers, with a React-only entry point

## Requirements

| | |
| --- | --- |
| Expo SDK (Expo apps only) | 54 or newer (developed and tested against SDK 57) |
| iOS | 16.4+ |
| Android | API 24+ (Android 7.0), with Google Play Services **23.08.15 or newer** |
| Web | React DOM with hooks, HTTPS or localhost, and [Google Identity Services](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) |

## Install

For standalone React apps, run `npm install essential-google-signin` and use the
[`/web` entry point](#web). You can use it without Expo or React Native.

For Expo apps, run

```bash
npx expo install essential-google-signin
```

Android and iOS require a development build with native code. Expo Go cannot load this module.

## Google Cloud setup

You need up to three OAuth 2.0 client IDs from the
[Google Cloud console](https://console.cloud.google.com/apis/credentials), under
**APIs & Services → Credentials**.

**Web client ID — required on every platform.** Create a client of type *Web application*.
For browser apps, add each site to **Authorized JavaScript origins**. Include the scheme,
hostname and port, with no path. For local development add `http://localhost` and each
port you use, such as `http://localhost:5173` (Vite) or `http://localhost:8081` (Expo).
Use HTTPS in production. Keep client secrets off the client.

**iOS client ID — required for iOS.** Create a client of type *iOS* with your bundle identifier.

**Android client ID — optional.** Create a client of type *Android* with your package name and
signing certificate SHA-1:

```bash
cd android && ./gradlew signingReport   # SHA1 under "Variant: debug"
```

Registering that client is what lets Google match your app; the client ID string itself is never
sent by Credential Manager, so passing it to the plugin is optional and only recorded for debugging.

## Web

Use `essential-google-signin/web` in standalone React apps. In Expo web, use the same
code with the root import `essential-google-signin`. Use one entry point per page.

```tsx
"use client";

import { useEffect, useState } from "react";
import Google, { GoogleSigninButton, type GoogleUser } from "essential-google-signin/web";

export function Login({ webClientId }: { webClientId: string }) {
  const [user, setUser] = useState<GoogleUser | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Google.configure({ webClientId }).catch((e) => setError(String(e)));
  }, [webClientId]);

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {user ? (
        <button onClick={async () => {
          try {
            await Google.signOut();
          } catch (e) {
            setError(String(e));
          } finally {
            setUser(await Google.getCurrentUser());
          }
        }}>
          Sign out {user.email}
        </button>
      ) : (
        <GoogleSigninButton
          onSuccess={(account) => {
            // Display only. Verify account.idToken on your backend before granting access.
            setError("");
            setUser(account);
          }}
          onError={(error) => setError(error.message)}
        />
      )}
    </>
  );
}
```

### Browser behavior

- **Configuration.** Call `configure({ webClientId })` in a client effect. Imports and server
  rendering do not access the DOM. The button waits for configuration. Concurrent calls with
  identical options share initialization, including in React Strict Mode. Retry a failed
  script load by calling `configure` again. Avoid initializing GIS separately on the same page.
- **Interaction.** Google controls the popup and button. Use `onSuccess` and `onError`.
  The button renders nothing when disabled or missing `onSuccess`. Google does not report
  every dismissal, so avoid locking your UI while awaiting a callback. Both `signIn()` and
  `signInSilently()` reject with `ERR_NOT_SUPPORTED` on web. See
  [Google's button integration rules](https://developers.google.com/identity/gsi/web/guides/integrate).
- **Sessions.** `getCurrentUser()` returns the in-memory user until token expiry, reload,
  sign-out or revocation. The library writes no tokens to browser storage. Use your own
  backend session for persistence. `signOut()` clears the local user and disables Google
  auto-selection. It leaves the user's Google session alone. `revokeAccess()` asks Google
  to revoke consent for the current account. It requires an unexpired user.
  If disabling auto-selection fails after sign-out or successful revocation, the
  local user has already been cleared. Call `getCurrentUser()` to refresh your UI
  even when the operation rejects.
- **Nonce.** To bind sign-in to a server challenge, pass `webNonce` with `webClientId`
  before the first button appears. A missing or mismatched claim yields `ERR_TOKEN`.
  [Google's initialization](https://developers.google.com/identity/gsi/web/reference/js-reference)
  is page-wide. After a successful nonce-bound login, load a new page with a fresh challenge
  for the next login. Your server must verify and consume that challenge once.
- **Browser policy.** Allow `https://accounts.google.com/gsi/client` in `script-src`,
  `https://accounts.google.com/gsi/` in `frame-src` and `connect-src`, and
  `https://accounts.google.com/gsi/style` in `style-src` when using a restrictive CSP.
  See [Google's setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
  for popup isolation and FedCM. If Google logs an origin error, check the exact origin
  on the Web application OAuth client, including the development port.

## Native configuration

Add the plugin to your app config:

```json
{
  "expo": {
    "plugins": [
      [
        "essential-google-signin",
        {
          "webClientId": "YOUR_WEB_CLIENT_ID.apps.googleusercontent.com",
          "iosClientId": "YOUR_IOS_CLIENT_ID.apps.googleusercontent.com",
          "androidClientId": "YOUR_ANDROID_CLIENT_ID.apps.googleusercontent.com"
        }
      ]
    ]
  }
}
```

Then regenerate the native projects:

```bash
npx expo prebuild --clean
```

The plugin writes the client IDs into `AndroidManifest.xml`, writes `GIDClientID` and
`GIDServerClientID` plus the reversed-client-ID URL scheme into `Info.plist`, and patches the
`Podfile` with `:modular_headers => true` for GoogleSignIn's Objective-C dependencies.

It does **not** modify your `AppDelegate`. The OAuth callback is handled by an
`ExpoAppDelegateSubscriber` registered by the module itself, which works with both the Swift
AppDelegate used since SDK 53 and the older Objective-C one.

### Plugin options

| Option | Required | Notes |
| --- | --- | --- |
| `webClientId` | Yes | Type *Web application*. Becomes the ID token audience on all platforms. |
| `iosClientId` | On iOS | Type *iOS*. Required unless the project is Android-only. |
| `androidClientId` | No | Type *Android*. Recorded in the manifest; never sent at runtime. |

The plugin fails the build on a client ID that isn't a `*.apps.googleusercontent.com` value, or when
`webClientId` is accidentally set to the iOS or Android client ID — the usual cause of
`BAD_AUTHENTICATION` at runtime.

## Native usage

```tsx
import EssentialGoogleSignin, {
  GoogleSigninErrorCode,
  getGoogleSigninErrorCode,
  isCancelledError,
  type GoogleUser,
} from "essential-google-signin";
import { useEffect, useState } from "react";
import { Button, Platform, Text, View } from "react-native";

export default function App() {
  const [user, setUser] = useState<GoogleUser | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") return;

    (async () => {
      await EssentialGoogleSignin.configure();

      try {
        // Android may show a chooser if multiple accounts qualify.
        setUser(await EssentialGoogleSignin.signInSilently());
      } catch (error) {
        if (isCancelledError(error)) return;
        if (getGoogleSigninErrorCode(error) !== GoogleSigninErrorCode.NoCredential) {
          throw error;
        }
      }
    })();
  }, []);

  if (Platform.OS === "web") return null;

  const signIn = async () => {
    try {
      setUser(await EssentialGoogleSignin.signIn());
    } catch (error) {
      // Cancellation is a normal outcome, not a failure.
      if (isCancelledError(error)) return;
      throw error;
    }
  };

  return (
    <View>
      {user ? (
        <>
          <Text>Signed in as {user.email}</Text>
          <Button
            title="Sign out"
            onPress={async () => {
              await EssentialGoogleSignin.signOut();
              setUser(null);
            }}
          />
        </>
      ) : (
        <Button title="Sign in with Google" onPress={signIn} />
      )}
    </View>
  );
}
```

### Native button

```tsx
import EssentialGoogleSignin, { GoogleSigninButton } from "essential-google-signin";

<GoogleSigninButton
  size={GoogleSigninButton.Size.Wide}
  color={GoogleSigninButton.Color.Dark}
  onPress={() => EssentialGoogleSignin.signIn()}
/>;
```

| Prop | Values |
| --- | --- |
| `size` | `Size.Standard` (230×48), `Size.Wide` (312×48), `Size.Icon` (48×48) |
| `color` | `Color.Light`, `Color.Dark` |
| `disabled` | `boolean` |
| `onPress` | Native only. Preserves manual sign-in and takes precedence over `onSuccess`. |
| `onSuccess` | Enables button-managed sign-in and receives a `GoogleUser`. Required for web. |
| `onError` | `(error: GoogleSigninError) => void`. Handle `configure()` rejections separately. |

For a shared button across all platforms, pass `onSuccess` and `onError` without `onPress`.

## API

### `configure(options?): Promise<ConfigureResult>`

Reads the native client IDs from the plugin or takes the web client ID at runtime. Await configuration before signing in.

```ts
type ConfigureOptions = {
  webClientId?: string; // Required on web
  webNonce?: string;    // Optional server challenge for the web page
  /** Android only. `false` always shows the account chooser. Default `true`. */
  androidAutoSelectEnabled?: boolean;
};

type ConfigureResult = {
  webClientId: string | null;   // Native server client ID or the ID passed on web.
  androidClientId: string | null; // Android only, informational
  iosClientId: string | null;     // iOS only
};
```

Throws `ERR_CONFIG` when the client IDs are missing or invalid.

### `signIn(options?): Promise<GoogleUser>`

Runs the native interactive flow. On web use the Google button.

```ts
type SignInOptions = {
  /**
   * Sent verbatim and checked against the token's `nonce` claim before resolving.
   * Generate it on your server and compare it there too. When omitted,
   * Android generates a nonce and iOS uses the SDK default.
   */
  nonce?: string;
};
```

Rejects with `ERR_SIGN_IN_CANCELLED` when the user backs out — check for that before treating a
rejection as a failure.

### `signInSilently(): Promise<GoogleUser>`

Unavailable on web. On iOS, restores the SDK's saved session and refreshes expired tokens. On Android, asks
Credential Manager for previously authorized accounts with automatic selection enabled.
Android can still show a chooser, for example when multiple accounts qualify. Handle
`ERR_SIGN_IN_CANCELLED` if the user dismisses it. If your app must avoid UI at launch,
wait for a user action before calling this method on Android.

Rejects with `ERR_NO_CREDENTIAL` when nobody is signed in — the expected first-launch outcome, not
an error worth surfacing.

### `getCurrentUser(): Promise<GoogleUser | null>`

Reads the current user without starting a sign-in or restoring a saved session. After a cold
start, call `signInSilently()` to restore the iOS session or request a returning Android account.
Android only remembers the last sign-in during the current process.

### `signOut(): Promise<void>`

Clears the local session. Does not revoke the grant.

### `revokeAccess(): Promise<void>`

Revokes the app's access entirely.

**iOS and web.** Android's Credential Manager ID-token flow holds no on-device grant to revoke, so this
rejects with `ERR_NOT_SUPPORTED` there. Revoke from your backend instead, then call `signOut()`.

### `hasPlayServices(): Promise<boolean>`

Whether Google Play Services is available. Always `true` on iOS, always `false` on web.

### Types

```ts
type GoogleUser = {
  id: string;                 // the `sub` claim — Google's stable account ID
  email: string;
  emailVerified: boolean;     // false when the claim is absent
  name: string | null;
  givenName: string | null;
  familyName: string | null;
  pictureUrl: string | null;
  locale: string | null;      // in practice, Android only
  idToken: string;            // audience is your web client ID on all platforms
};
```

Fields Google omits are `null`, not `""`, so "absent" is distinguishable from "blank".

## Error handling

`GoogleSigninButton` passes a `GoogleSigninError` to `onError` on all platforms.
TypeScript infers `error.code` as the `GoogleSigninErrorCode` union. Unexpected
failures use `ERR_SIGN_IN_FAILED`. When the library wraps an exception, the
original value is available as `error.cause`.
The `GoogleSigninError` constructor still accepts a string code. It maps
unrecognized codes to `ERR_SIGN_IN_FAILED`.

```tsx
<GoogleSigninButton
  onSuccess={handleSignIn}
  onError={(error) => {
    if (error.code === GoogleSigninErrorCode.Cancelled) return;
    setError(error.message);
  }}
/>
```

When calling methods directly, use `getGoogleSigninErrorCode` to read the code
from an unknown value in a `catch` block.

```ts
import { GoogleSigninErrorCode, getGoogleSigninErrorCode } from "essential-google-signin";

switch (getGoogleSigninErrorCode(error)) {
  case GoogleSigninErrorCode.Cancelled:
    break; // user backed out
  case GoogleSigninErrorCode.NoCredential:
    break; // nobody signed in
  default:
    reportError(error);
}
```

| Code | Meaning |
| --- | --- |
| `ERR_SIGN_IN_CANCELLED` | The user dismissed the sheet or dialog. Not a failure. |
| `ERR_NO_CREDENTIAL` | No eligible Google account. Expected from `signInSilently()`. |
| `ERR_NOT_CONFIGURED` | `signIn()` was called before `configure()` resolved. |
| `ERR_CONFIG` | Missing, invalid or conflicting configuration. Check the native plugin or the web options passed to `configure()`. |
| `ERR_PLAY_SERVICES_UNAVAILABLE` | Android: Play Services missing or out of date. |
| `ERR_TOKEN` | The ID token could not be decoded, or its nonce did not match. |
| `ERR_NO_UI_CONTEXT` | No activity, view controller or browser document. |
| `ERR_NOT_SUPPORTED` | No equivalent on this platform — `revokeAccess()` on Android, `signIn()` and `signInSilently()` on web. |
| `ERR_SIGN_IN_FAILED` | Anything else during sign-in. |
| `ERR_SIGN_OUT_FAILED` | Anything else during sign-out. |

`isCancelledError(error)` is a shorthand for the first row.

## Backend verification

The button callback or native `signIn()` gives you an ID token. Trust it only after your server verifies it. The audience is your
**web client ID on all platforms**, so a single check covers everything:

```js
const { OAuth2Client } = require("google-auth-library");
const client = new OAuth2Client(WEB_CLIENT_ID);

async function verify(idToken) {
  const ticket = await client.verifyIdToken({ idToken, audience: WEB_CLIENT_ID });
  const payload = ticket.getPayload();
  return { id: payload.sub, email: payload.email, name: payload.name };
}
```

The module decodes claims locally for display. [Verify the ID token on your server](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
before creating a session. Use `sub` for the account ID. If you issued a nonce, also compare
the verified nonce claim to your stored challenge and consume it before granting access.

## Platform notes

| | Android | iOS |
| --- | --- | --- |
| Implementation | Credential Manager | GoogleSignIn SDK |
| Session persists across restarts | No — use `signInSilently()` | Yes |
| `getCurrentUser()` after a restart | `null` | `null` until restored or signed in |
| `revokeAccess()` | `ERR_NOT_SUPPORTED` | Supported |
| `locale` claim | Usually present | Usually absent |
| `androidAutoSelectEnabled` | Applies | Ignored |

## Troubleshooting

**`ERR_CONFIG` / "No web client ID in AndroidManifest.xml"** — the plugin didn't run, or the native
project is stale. Run `npx expo prebuild --clean`. Note that 1.0.0 changed the manifest metadata
keys, so a project prebuilt with 0.x must be regenerated.

**Android: `ERR_PLAY_SERVICES_UNAVAILABLE`, or "getCredentialAsync no provider dependencies found"**
— Google Play Services on the device is older than the 23.08.15 that Credential Manager's Google
provider requires, so it declines to act as a provider. Despite the wording, the underlying message
is not about a missing Gradle dependency.

This bites most often on emulators: many system images ship a Play Services from the year the image
was cut, and it is never updated. Check with `adb shell dumpsys package com.google.android.gms | grep versionName`,
and use a recent Google Play system image or a real device. `hasPlayServices()` checks against this
same minimum, so it returns `false` on such a device rather than a misleading `true`.

**Android: "Cannot find a matching credential"** — the SHA-1 in the Google Cloud console doesn't
match the certificate the app was signed with. Get it from `./gradlew signingReport` and add it to
your *Android* OAuth client. Remember that debug, release, and Play App Signing all use different
certificates.

**Android: `BAD_AUTHENTICATION` / "Long live credential not available"** — `webClientId` is not
actually a *Web application* client. The plugin now rejects the obvious cases at build time.

**iOS: "Your app is missing support for the following URL schemes"** — the reversed client ID isn't
in `Info.plist`. Run `npx expo prebuild --clean`.

**iOS: "package 'apple' is using Swift tools version 6.2.0 but the installed version is 6.1.0"** —
Expo SDK 57 ships Swift packages requiring Swift tools 6.2, so it needs Xcode 26 or newer. Update
Xcode, or on CI use a runner image that provides it.

**iOS: "cannot inherit from class 'SharedObject' (compiled with Swift 5.10)"** — a stale `ios/Pods`
left over from an earlier Expo SDK. Run `npx expo prebuild --platform ios --clean`.

**iOS: "could not build Objective-C module 'GoogleUtilities'"** — GoogleSignIn 8.0+ pulls in
`AppCheckCore`, whose Objective-C dependencies ship without module maps. The plugin patches the
Podfile for this automatically; if you manage your Podfile by hand, add after `use_native_modules!`:

```ruby
pod 'GoogleUtilities', :modular_headers => true
pod 'RecaptchaInterop', :modular_headers => true
```

**A backend rejects iOS tokens but accepts Android ones** — that was the pre-1.0 behavior, where iOS
tokens were minted for the iOS client ID. Upgrade and re-prebuild so `GIDServerClientID` is written.

## Migrating from 0.5.x

`signIn()` used to resolve `{ success: true, data: {...} }`. It now resolves the user directly:

```diff
- const result = await EssentialGoogleSignin.signIn();
- setUser(result.data);
+ const user = await EssentialGoogleSignin.signIn();
+ setUser(user);
```

Also changed:

- `signOut()` resolves `undefined` instead of `{ success: true }`.
- `configure()` resolves the actual client IDs instead of `{ success: true }` — it previously
  contradicted its own type.
- `GoogleUserData` is now `GoogleUser`; the old name remains as a deprecated alias.
- Optional profile fields are `null` instead of `""`.
- Error codes changed: `SIGN_IN_ERROR` became `ERR_SIGN_IN_FAILED`, and cancellation now has its own
  `ERR_SIGN_IN_CANCELLED` rather than being indistinguishable from a real failure.
- **iOS ID tokens now carry the web client ID as their audience.** If your backend was verifying iOS
  tokens against the iOS client ID as a workaround, switch it to the web client ID.
- The Android manifest metadata moved out of the Play Games namespace, so
  `npx expo prebuild --clean` is required.
- `androidClientId` is now optional in the plugin config.
- New: `signInSilently()`, `getCurrentUser()`, `revokeAccess()`, `signIn({ nonce })`,
  `GoogleSigninErrorCode`, `getGoogleSigninErrorCode()`, `isCancelledError()`.

## Development

The standalone React example is in `example-web/`. Run `npm ci && npm run build` in
the repo root, then `npm ci` in `example-web/`. That install copies the local package.
After rebuilding the library, repeat the example install to pick up the new files.
Set `VITE_GOOGLE_CLIENT_ID` in `example-web/.env.local` and run `npm run dev`.
For its offline browser test, install the Expo example's dev dependencies first
(the two apps share a Playwright script) and run `npm test` in `example-web/`.

For the Expo example, set the public IDs in `example/.env.local` and run

```bash
npm install
npm run build
npm run lint
npm test

cd example
npm install
npm run test:web     # exports the example and opens it in headless Chrome
npx expo prebuild --clean
npx expo run:ios      # or run:android
```

Set the example client IDs using `example/.env.dummy` as a template. Use public client IDs
only. Both web smoke tests use a mocked Google SDK and work with placeholder IDs.
They use an installed copy of Chrome by default. To test other engines, run
`npx playwright-core install firefox webkit` in `example/`, then prefix either
test command with `TEST_BROWSER=firefox` or `TEST_BROWSER=webkit`.

The example app doubles as a test harness. **Run checks** exercises the whole API and asserts the
contract — that `configure()` returns the client IDs, that the user object's optional fields are
`null` rather than `""`, that the ID token's audience is the web client ID, and that
`revokeAccess()` rejects with `ERR_NOT_SUPPORTED` on Android. The **ID token** card decodes the
token in place so you can read `aud`, `nonce` and expiry without leaving the app, and the two
interactive checks cover the paths that need a human: dismissing the sheet should give
`ERR_SIGN_IN_CANCELLED`, and a supplied nonce should come back in the token.

## License

MIT © [Kevin Jossendal](https://github.com/kjossendal)
