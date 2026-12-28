import { requireNativeView } from "expo";
import { useRef } from "react";
import { StyleSheet } from "react-native";

import type { GoogleSigninButtonProps } from "./EssentialGoogleSignin.types";
import signin from "./EssentialGoogleSigninModule";
import { Color, Size } from "./buttonConstants";
import { toGoogleSigninError } from "./errors";

export { Color, Size };

type NativeButtonProps = Omit<
  GoogleSigninButtonProps,
  "onPress" | "onSuccess" | "onError"
> & {
  onButtonPress?: () => void;
};

const NativeButton = requireNativeView<NativeButtonProps>(
  "EssentialGoogleSignin",
);

export function GoogleSigninButton({
  size = Size.Standard,
  style,
  onPress,
  onSuccess,
  onError,
  ...rest
}: GoogleSigninButtonProps) {
  const pending = useRef(false);
  async function handlePress() {
    if (!onSuccess || pending.current || rest.disabled) return;
    pending.current = true;
    try {
      let user;
      try {
        user = await signin.signIn();
      } catch (cause) {
        await (onError ?? console.error)(toGoogleSigninError(cause));
        return;
      }
      // Errors thrown by app callbacks belong to the app.
      await onSuccess(user);
    } finally {
      pending.current = false;
    }
  }

  const sizeStyle =
    size === Size.Icon
      ? styles.icon
      : size === Size.Wide
        ? styles.wide
        : styles.standard;
  return (
    <NativeButton
      size={size}
      style={[sizeStyle, style]}
      onButtonPress={onPress ?? handlePress}
      {...rest}
    />
  );
}

GoogleSigninButton.Color = Color;
GoogleSigninButton.Size = Size;

const styles = StyleSheet.create({
  icon: { width: 48, height: 48 },
  standard: { width: 230, height: 48 },
  wide: { width: 312, height: 48 },
});
