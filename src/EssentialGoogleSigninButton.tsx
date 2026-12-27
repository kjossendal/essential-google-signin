import { requireNativeView } from "expo";
import { StyleSheet } from "react-native";

import type { GoogleSigninButtonProps } from "./EssentialGoogleSignin.types";
import { Color, Size } from "./buttonConstants";

export { Color, Size };

type NativeButtonProps = Omit<GoogleSigninButtonProps, "onPress"> & {
  onButtonPress?: () => void;
};

const NativeButton = requireNativeView<NativeButtonProps>(
  "EssentialGoogleSignin",
);

export function GoogleSigninButton({
  size = Size.Standard,
  style,
  onPress,
  ...rest
}: GoogleSigninButtonProps) {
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
      onButtonPress={onPress}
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
