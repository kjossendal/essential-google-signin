import ExpoModulesCore
import GoogleSignIn

private let ERR_CONFIG = "ERR_CONFIG"
private let ERR_NOT_CONFIGURED = "ERR_NOT_CONFIGURED"
private let ERR_SIGN_IN_CANCELLED = "ERR_SIGN_IN_CANCELLED"
private let ERR_NO_CREDENTIAL = "ERR_NO_CREDENTIAL"
private let ERR_TOKEN = "ERR_TOKEN"
private let ERR_NO_UI_CONTEXT = "ERR_NO_UI_CONTEXT"
private let ERR_SIGN_IN_FAILED = "ERR_SIGN_IN_FAILED"
private let ERR_SIGN_OUT_FAILED = "ERR_SIGN_OUT_FAILED"

/// Carries one of the shared error codes across to JavaScript, so a `catch`
/// block reads the same on iOS as it does on Android.
internal final class GoogleSigninException: Exception {
  private let codeValue: String
  private let reasonValue: String

  init(_ code: String, _ reason: String) {
    self.codeValue = code
    self.reasonValue = reason
    super.init()
  }

  override var code: String { codeValue }
  override var reason: String { reasonValue }
}

internal struct ConfigureOptions: Record {
  // Accepted for parity with Android, where it selects the Credential Manager
  // behavior. iOS always shows the account chooser.
  @Field var androidAutoSelectEnabled: Bool = true
}

internal struct SignInOptions: Record {
  @Field var nonce: String?
}

public class EssentialGoogleSigninModule: Module {
  // The client IDs live on GIDSignIn.sharedInstance.configuration once set, so
  // there is nothing else worth holding onto here.
  private var isConfigured = false

  public func definition() -> ModuleDefinition {
    Name("EssentialGoogleSignin")

    AsyncFunction("hasPlayServices") { () -> Bool in
      // iOS has no Play Services. Reporting `true` keeps calling code uniform.
      return true
    }

    AsyncFunction("configure") { (_: ConfigureOptions?) -> [String: Any] in
      guard let clientId = Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String,
            !clientId.isEmpty else {
        throw GoogleSigninException(
          ERR_CONFIG,
          "No GIDClientID in Info.plist. Add the essential-google-signin config plugin with an "
            + "\"iosClientId\" and run `npx expo prebuild --clean`."
        )
      }

      // Optional, but without it the ID token's audience is the iOS client ID
      // and a backend verifying against the web client ID rejects every iOS
      // login. The config plugin writes it whenever a webClientId is given.
      let serverClientId = Bundle.main.object(forInfoDictionaryKey: "GIDServerClientID") as? String
      let resolvedServerClientId = (serverClientId?.isEmpty == false) ? serverClientId : nil

      self.isConfigured = true

      GIDSignIn.sharedInstance.configuration = GIDConfiguration(
        clientID: clientId,
        serverClientID: resolvedServerClientId
      )

      return [
        "webClientId": resolvedServerClientId ?? NSNull(),
        "androidClientId": NSNull(),
        "iosClientId": clientId
      ]
    }

    AsyncFunction("signIn") { (options: SignInOptions?, promise: Promise) in
      guard self.isConfigured else {
        promise.reject(
          GoogleSigninException(
            ERR_NOT_CONFIGURED,
            "Google Sign-In is not configured. Await configure() before signing in."
          )
        )
        return
      }

      guard let controller = self.appContext?.utilities?.currentViewController() else {
        promise.reject(
          GoogleSigninException(
            ERR_NO_UI_CONTEXT,
            "No view controller is available to present Google Sign-In on."
          )
        )
        return
      }

      let callerNonce = options?.nonce

      GIDSignIn.sharedInstance.signIn(
        withPresenting: controller,
        hint: nil,
        additionalScopes: nil,
        nonce: callerNonce
      ) { result, error in
        if let error {
          promise.reject(Self.mapSignInError(error))
          return
        }
        guard let user = result?.user else {
          promise.reject(
            GoogleSigninException(ERR_SIGN_IN_FAILED, "Google Sign-In returned no user.")
          )
          return
        }
        do {
          promise.resolve(
            try Self.userPayload(from: user, nonce: callerNonce, requireNonce: callerNonce != nil)
          )
        } catch {
          promise.reject(error)
        }
      }
    }
    .runOnQueue(.main)

    AsyncFunction("signInSilently") { (promise: Promise) in
      guard self.isConfigured else {
        promise.reject(
          GoogleSigninException(
            ERR_NOT_CONFIGURED,
            "Google Sign-In is not configured. Await configure() before signing in."
          )
        )
        return
      }

      guard GIDSignIn.sharedInstance.hasPreviousSignIn() else {
        promise.reject(
          GoogleSigninException(ERR_NO_CREDENTIAL, "Nobody is signed in on this device.")
        )
        return
      }

      // Also refreshes the tokens if they have expired.
      GIDSignIn.sharedInstance.restorePreviousSignIn { user, error in
        if let error {
          promise.reject(Self.mapSignInError(error))
          return
        }
        guard let user else {
          promise.reject(
            GoogleSigninException(ERR_NO_CREDENTIAL, "Nobody is signed in on this device.")
          )
          return
        }
        do {
          promise.resolve(try Self.userPayload(from: user, nonce: nil, requireNonce: false))
        } catch {
          promise.reject(error)
        }
      }
    }
    .runOnQueue(.main)

    AsyncFunction("getCurrentUser") { () -> [String: Any]? in
      guard let user = GIDSignIn.sharedInstance.currentUser else {
        return nil
      }
      return try? Self.userPayload(from: user, nonce: nil, requireNonce: false)
    }
    .runOnQueue(.main)

    AsyncFunction("signOut") {
      GIDSignIn.sharedInstance.signOut()
    }
    .runOnQueue(.main)

    AsyncFunction("revokeAccess") { (promise: Promise) in
      GIDSignIn.sharedInstance.disconnect { error in
        if let error {
          promise.reject(
            GoogleSigninException(
              ERR_SIGN_OUT_FAILED,
              "Could not revoke access: \(error.localizedDescription)"
            )
          )
          return
        }
        promise.resolve()
      }
    }
    .runOnQueue(.main)

    View(EssentialGoogleSigninButtonView.self) {
      Events("onButtonPress")
      Prop("size") { (view: EssentialGoogleSigninButtonView, size: Int) in
        view.signInButton.style = GIDSignInButtonStyle(rawValue: size) ?? .standard
      }
      Prop("color") { (view: EssentialGoogleSigninButtonView, color: String?) in
        view.signInButton.colorScheme = color == "light" ? .light : .dark
      }
      Prop("disabled") { (view: EssentialGoogleSigninButtonView, disabled: Bool) in
        view.signInButton.isEnabled = !disabled
      }
    }
  }

  // MARK: - User payload

  /// Builds the same shape Android returns, from the same source: the claims of
  /// the ID token. Profile data from the SDK fills in anything the token omits.
  private static func userPayload(
    from user: GIDGoogleUser,
    nonce: String?,
    requireNonce: Bool
  ) throws -> [String: Any] {
    guard let idToken = user.idToken?.tokenString else {
      throw GoogleSigninException(ERR_TOKEN, "Google Sign-In returned no ID token.")
    }

    let claims = try decodeClaims(idToken)

    let returnedNonce = claims["nonce"] as? String
    if let nonce, let returnedNonce, returnedNonce != nonce {
      throw GoogleSigninException(
        ERR_TOKEN,
        "The ID token's nonce does not match the one sent with the request."
      )
    }
    if requireNonce && returnedNonce == nil {
      throw GoogleSigninException(
        ERR_TOKEN,
        "A nonce was requested but the ID token does not carry one."
      )
    }

    guard let id = (claims["sub"] as? String) ?? user.userID else {
      throw GoogleSigninException(ERR_TOKEN, "The ID token has no subject claim.")
    }

    let profile = user.profile
    let pictureUrl = (claims["picture"] as? String)
      ?? profile?.imageURL(withDimension: 100)?.absoluteString

    return [
      "id": id,
      "email": (claims["email"] as? String) ?? profile?.email ?? "",
      "emailVerified": boolClaim(claims["email_verified"]),
      "name": nullable((claims["name"] as? String) ?? profile?.name),
      "givenName": nullable((claims["given_name"] as? String) ?? profile?.givenName),
      "familyName": nullable((claims["family_name"] as? String) ?? profile?.familyName),
      "pictureUrl": nullable(pictureUrl),
      "locale": nullable(claims["locale"] as? String),
      "idToken": idToken
    ]
  }

  /// Reads the token's payload locally. No signature check and no network call —
  /// the token came straight from the SDK, and the verification that matters
  /// happens on the backend that receives it.
  private static func decodeClaims(_ idToken: String) throws -> [String: Any] {
    let segments = idToken.components(separatedBy: ".")
    guard segments.count >= 2 else {
      throw GoogleSigninException(ERR_TOKEN, "The Google ID token is not a well-formed JWT.")
    }

    var base64 = segments[1]
      .replacingOccurrences(of: "-", with: "+")
      .replacingOccurrences(of: "_", with: "/")
    while base64.count % 4 != 0 {
      base64 += "="
    }

    guard let data = Data(base64Encoded: base64),
          let claims = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      throw GoogleSigninException(ERR_TOKEN, "The Google ID token payload could not be decoded.")
    }
    return claims
  }

  /// Google sends `email_verified` as a boolean, but it has been a string historically.
  private static func boolClaim(_ value: Any?) -> Bool {
    if let bool = value as? Bool {
      return bool
    }
    if let string = value as? String {
      return string.lowercased() == "true"
    }
    return false
  }

  private static func nullable(_ value: String?) -> Any {
    guard let value, !value.isEmpty else {
      return NSNull()
    }
    return value
  }

  // MARK: - Errors

  private static func mapSignInError(_ error: Error) -> Exception {
    let nsError = error as NSError

    if nsError.domain == kGIDSignInErrorDomain {
      switch nsError.code {
      case GIDSignInError.canceled.rawValue:
        return GoogleSigninException(ERR_SIGN_IN_CANCELLED, "The user cancelled Google Sign-In.")
      case GIDSignInError.hasNoAuthInKeychain.rawValue:
        return GoogleSigninException(ERR_NO_CREDENTIAL, "Nobody is signed in on this device.")
      default:
        break
      }
    }

    return GoogleSigninException(ERR_SIGN_IN_FAILED, nsError.localizedDescription)
  }
}
