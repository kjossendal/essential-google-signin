import type { GoogleSigninButtonProps } from "./EssentialGoogleSignin.types";
import { Color, Size } from "./buttonConstants";

export { Color, Size };

// Expo throws on web even if a native view is only required and never rendered.
export function GoogleSigninButton(_props: GoogleSigninButtonProps) {
  return null;
}

GoogleSigninButton.Color = Color;
GoogleSigninButton.Size = Size;
