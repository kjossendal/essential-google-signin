package com.jossendal.essentialgooglesignin

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.util.Base64
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.SignInButton
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import org.json.JSONObject
import java.security.SecureRandom

// Written by the config plugin. Namespaced to this module — the Play Games keys
// this used to borrow belong to Play Games Services and collide with it.
private const val META_WEB_CLIENT_ID = "com.jossendal.essentialgooglesignin.WEB_CLIENT_ID"
private const val META_ANDROID_CLIENT_ID = "com.jossendal.essentialgooglesignin.ANDROID_CLIENT_ID"

/**
 * The Play Services version Credential Manager's Google provider needs — the
 * value of `CredentialProviderPlayServicesImpl.MIN_GMS_APK_VERSION`, which is
 * `@RestrictTo` and so can't be referenced directly.
 *
 * Only `hasPlayServices()` reads this, and only to answer in advance. The
 * authority is the provider itself: a device below this raises
 * `GetCredentialProviderConfigurationException`, which is mapped to the same
 * error code, so a stale constant here degrades the advice, never the outcome.
 */
private const val MIN_PLAY_SERVICES_VERSION = 230815045

private const val ERR_CONFIG = "ERR_CONFIG"
private const val ERR_NOT_CONFIGURED = "ERR_NOT_CONFIGURED"
private const val ERR_SIGN_IN_CANCELLED = "ERR_SIGN_IN_CANCELLED"
private const val ERR_NO_CREDENTIAL = "ERR_NO_CREDENTIAL"
private const val ERR_PLAY_SERVICES_UNAVAILABLE = "ERR_PLAY_SERVICES_UNAVAILABLE"
private const val ERR_TOKEN = "ERR_TOKEN"
private const val ERR_NO_UI_CONTEXT = "ERR_NO_UI_CONTEXT"
private const val ERR_NOT_SUPPORTED = "ERR_NOT_SUPPORTED"
private const val ERR_SIGN_IN_FAILED = "ERR_SIGN_IN_FAILED"
private const val ERR_SIGN_OUT_FAILED = "ERR_SIGN_OUT_FAILED"

class ConfigureOptions : Record {
  @Field
  var androidAutoSelectEnabled: Boolean = true
}

class SignInOptions : Record {
  @Field
  var nonce: String? = null
}

class EssentialGoogleSigninModule : Module() {

  /**
   * The application context — not the activity. Credential Manager and the
   * package manager only need a Context; an Activity is required by
   * `getCredential` alone, and reaching for one at construction time crashes
   * the module when the app starts without a foreground activity.
   */
  private val applicationContext: Context
    get() = appContext.reactContext
      ?: throw CodedException(ERR_SIGN_IN_FAILED, "The React context is unavailable.", null)

  private val activity: Activity
    get() = appContext.currentActivity
      ?: throw CodedException(
        ERR_NO_UI_CONTEXT,
        "No activity is available to present Google Sign-In on. Call this once the app is in the foreground.",
        null
      )

  // Created on first use, and re-attempted if that first attempt failed.
  private val credentialManager: CredentialManager by lazy {
    CredentialManager.create(applicationContext)
  }

  private var webClientId: String? = null
  private var androidClientId: String? = null
  private var autoSelectEnabled: Boolean = true

  // Credential Manager keeps no session of its own, so "current user" can only
  // mean whoever signed in during this process.
  private var currentUser: Map<String, Any?>? = null

  override fun definition() = ModuleDefinition {
    Name("EssentialGoogleSignin")

    AsyncFunction("hasPlayServices") {
      // Checked against the version Credential Manager needs, not merely
      // "installed at all" — an out-of-date Play Services passes the plain
      // check and then fails the sign-in.
      GoogleApiAvailability.getInstance()
        .isGooglePlayServicesAvailable(
          applicationContext,
          MIN_PLAY_SERVICES_VERSION
        ) == ConnectionResult.SUCCESS
    }

    AsyncFunction("configure") { options: ConfigureOptions? ->
      autoSelectEnabled = options?.androidAutoSelectEnabled ?: true

      val context = applicationContext
      val metaData = try {
        context.packageManager
          .getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
          .metaData
      } catch (e: PackageManager.NameNotFoundException) {
        throw CodedException(ERR_CONFIG, "Could not read the application's manifest metadata.", e)
      }

      webClientId = metaData?.getString(META_WEB_CLIENT_ID)?.takeIf { it.isNotBlank() }
      androidClientId = metaData?.getString(META_ANDROID_CLIENT_ID)?.takeIf { it.isNotBlank() }

      if (webClientId == null) {
        throw CodedException(
          ERR_CONFIG,
          "No web client ID in AndroidManifest.xml. Add the essential-google-signin config " +
            "plugin with a \"webClientId\" and run `npx expo prebuild --clean`.",
          null
        )
      }

      mapOf(
        "webClientId" to webClientId,
        "androidClientId" to androidClientId,
        "iosClientId" to null
      )
    }

    AsyncFunction("signIn") Coroutine { options: SignInOptions? ->
      val callerNonce = options?.nonce
      val nonce = callerNonce ?: randomNonce()

      val request = GetCredentialRequest.Builder()
        .addCredentialOption(
          GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(requireWebClientId())
            .setAutoSelectEnabled(autoSelectEnabled)
            .setNonce(nonce)
            .build()
        )
        .build()

      getCredential(request, nonce, requireNonce = callerNonce != null)
    }

    AsyncFunction("signInSilently") Coroutine { ->
      val nonce = randomNonce()

      // Restricted to accounts that have already authorized this app, so
      // Credential Manager can complete without showing anything.
      val request = GetCredentialRequest.Builder()
        .addCredentialOption(
          GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(true)
            .setServerClientId(requireWebClientId())
            .setAutoSelectEnabled(true)
            .setNonce(nonce)
            .build()
        )
        .build()

      getCredential(request, nonce, requireNonce = false)
    }

    AsyncFunction("getCurrentUser") {
      currentUser
    }

    AsyncFunction("signOut") Coroutine { ->
      try {
        credentialManager.clearCredentialState(ClearCredentialStateRequest())
      } catch (e: CodedException) {
        throw e
      } catch (e: Exception) {
        throw CodedException(ERR_SIGN_OUT_FAILED, e.message ?: "Could not sign out.", e)
      }
      currentUser = null
    }

    AsyncFunction("revokeAccess") {
      throw CodedException(
        ERR_NOT_SUPPORTED,
        "Android's Credential Manager ID-token flow holds no on-device grant to revoke. " +
          "Revoke the grant from your backend with the account's refresh token, then call signOut().",
        null
      )
    }

    View(EssentialGoogleSigninButtonView::class) {
      Events("onButtonPress")
      Prop("size") { view: EssentialGoogleSigninButtonView, size: Int ->
        view.signInButton.setSize(size)
      }
      Prop("color") { view: EssentialGoogleSigninButtonView, color: String? ->
        val scheme = if (color == "light") SignInButton.COLOR_LIGHT else SignInButton.COLOR_DARK
        view.signInButton.setColorScheme(scheme)
      }
      Prop("disabled") { view: EssentialGoogleSigninButtonView, disabled: Boolean ->
        view.signInButton.isEnabled = !disabled
      }
    }
  }

  private fun requireWebClientId(): String = webClientId
    ?: throw CodedException(
      ERR_NOT_CONFIGURED,
      "Google Sign-In is not configured. Await configure() before signing in.",
      null
    )

  private suspend fun getCredential(
    request: GetCredentialRequest,
    nonce: String,
    requireNonce: Boolean
  ): Map<String, Any?> {
    val activity = this.activity

    val response = try {
      credentialManager.getCredential(context = activity, request = request)
    } catch (e: GetCredentialCancellationException) {
      throw CodedException(ERR_SIGN_IN_CANCELLED, "The user cancelled Google Sign-In.", e)
    } catch (e: NoCredentialException) {
      throw CodedException(
        ERR_NO_CREDENTIAL,
        "No Google account is available for this app on this device.",
        e
      )
    } catch (e: GetCredentialProviderConfigurationException) {
      // Credential Manager found no usable provider. In practice this always
      // means Play Services is absent or older than the version
      // credentials-play-services-auth requires, which is common on emulator
      // images. Its own message ("no provider dependencies found") points at a
      // missing Gradle dependency instead, which sends people the wrong way.
      throw CodedException(
        ERR_PLAY_SERVICES_UNAVAILABLE,
        "Google Play Services is missing or too old for Credential Manager " +
          "(needs at least $MIN_PLAY_SERVICES_VERSION). Update Google Play Services, or use a " +
          "device or emulator image with a current version.",
        e
      )
    } catch (e: GetCredentialException) {
      throw CodedException(ERR_SIGN_IN_FAILED, e.message ?: "Google Sign-In failed.", e)
    }

    return userFrom(response, nonce, requireNonce).also { currentUser = it }
  }

  private fun userFrom(
    response: GetCredentialResponse,
    nonce: String,
    requireNonce: Boolean
  ): Map<String, Any?> {
    val credential = response.credential

    if (credential !is CustomCredential ||
      credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
    ) {
      throw CodedException(
        ERR_SIGN_IN_FAILED,
        "Expected a Google ID token credential but got \"${credential.type}\".",
        null
      )
    }

    val idToken = try {
      GoogleIdTokenCredential.createFrom(credential.data).idToken
    } catch (e: GoogleIdTokenParsingException) {
      throw CodedException(ERR_TOKEN, "The Google ID token credential could not be read.", e)
    }

    val claims = decodeIdTokenClaims(idToken)

    val returnedNonce = claims.stringClaim("nonce")
    if (returnedNonce != null && returnedNonce != nonce) {
      throw CodedException(
        ERR_TOKEN,
        "The ID token's nonce does not match the one sent with the request.",
        null
      )
    }
    if (returnedNonce == null && requireNonce) {
      throw CodedException(
        ERR_TOKEN,
        "A nonce was requested but the ID token does not carry one.",
        null
      )
    }

    val id = claims.stringClaim("sub")
      ?: throw CodedException(ERR_TOKEN, "The ID token has no subject claim.", null)

    return mapOf(
      "id" to id,
      "email" to (claims.stringClaim("email") ?: ""),
      "emailVerified" to claims.booleanClaim("email_verified"),
      "name" to claims.stringClaim("name"),
      "givenName" to claims.stringClaim("given_name"),
      "familyName" to claims.stringClaim("family_name"),
      "pictureUrl" to claims.stringClaim("picture"),
      "locale" to claims.stringClaim("locale"),
      "idToken" to idToken
    )
  }

  /**
   * Reads the token's payload without a network round-trip.
   *
   * Signature verification deliberately does not happen here: the credential
   * arrives over IPC from Google Play Services, and the check that actually
   * matters happens on the backend that receives `idToken`. Verifying on-device
   * only added a call to Google's cert endpoint that made sign-in fail offline.
   */
  private fun decodeIdTokenClaims(idToken: String): JSONObject {
    val parts = idToken.split(".")
    if (parts.size < 2) {
      throw CodedException(ERR_TOKEN, "The Google ID token is not a well-formed JWT.", null)
    }

    return try {
      val payload = Base64.decode(
        parts[1],
        Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
      )
      JSONObject(String(payload, Charsets.UTF_8))
    } catch (e: Exception) {
      throw CodedException(ERR_TOKEN, "The Google ID token payload could not be decoded.", e)
    }
  }

  private fun randomNonce(): String {
    val bytes = ByteArray(32)
    SecureRandom().nextBytes(bytes)
    return bytes.joinToString("") { "%02x".format(it) }
  }
}

/** `null` for absent, JSON null, and empty — so callers can tell "missing" from "blank". */
private fun JSONObject.stringClaim(key: String): String? {
  if (!has(key) || isNull(key)) {
    return null
  }
  return optString(key, "").takeIf { it.isNotEmpty() }
}

/** Google sends `email_verified` as a boolean, but it has been a string historically. */
private fun JSONObject.booleanClaim(key: String): Boolean = when (val value = opt(key)) {
  is Boolean -> value
  is String -> value.equals("true", ignoreCase = true)
  else -> false
}
