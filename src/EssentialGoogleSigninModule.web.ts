import { NativeModule, registerWebModule } from "expo";

import { client } from "./web/client";

class EssentialGoogleSigninModule extends NativeModule {
  configure = client.configure;
  hasPlayServices = client.hasPlayServices;
  getCurrentUser = client.getCurrentUser;
  signIn = client.signIn;
  signInSilently = client.signInSilently;
  signOut = client.signOut;
  revokeAccess = client.revokeAccess;
}

export default registerWebModule(
  EssentialGoogleSigninModule,
  "EssentialGoogleSignin",
);
