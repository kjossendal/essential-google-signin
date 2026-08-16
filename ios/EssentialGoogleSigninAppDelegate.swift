import ExpoModulesCore
import GoogleSignIn

/// Hands OAuth callback URLs to the GoogleSignIn SDK.
///
/// This replaces the AppDelegate source patching the config plugin used to do.
/// That patch matched an Objective-C AppDelegate and silently did nothing once
/// Expo SDK 53 switched the template to Swift. Registering a subscriber through
/// `expo-module.config.json` works on every SDK and in both languages, and
/// needs no changes to the app's own source.
@objc(EssentialGoogleSigninAppDelegate)
public class EssentialGoogleSigninAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return GIDSignIn.sharedInstance.handle(url)
  }
}
