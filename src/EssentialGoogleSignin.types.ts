import type { ViewProps } from "react-native";

import type { ButtonOptions } from "./types";

export type {
  ConfigureOptions,
  ConfigureResult,
  GoogleUser,
  GoogleUserData,
  SignInOptions,
} from "./types";

export type GoogleSigninButtonProps = ViewProps &
  ButtonOptions & {
    /** Native only. Takes precedence over the button-managed sign-in flow. */
    onPress?: () => void;
  };
