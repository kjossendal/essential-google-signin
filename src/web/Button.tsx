"use client";

import { useEffect, useRef } from "react";

import { Color, Size } from "../buttonConstants";
import type { ButtonOptions } from "../types";
import { mountButton } from "./client";

export function GoogleSigninButton({
  size = Size.Standard,
  color = Color.Light,
  disabled,
  onSuccess,
  onError,
}: ButtonOptions) {
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onSuccess, onError });
  const active = !disabled && Boolean(onSuccess);

  // Callback changes should not tear down Google's iframe during sign-in.
  useEffect(() => {
    callbacks.current = { onSuccess, onError };
  }, [onSuccess, onError]);

  useEffect(() => {
    if (!active || !host.current) return;
    return mountButton(
      host.current,
      {
        type: size === Size.Icon ? "icon" : "standard",
        size: "large",
        theme: color === Color.Dark ? "filled_black" : "outline",
        width: size === Size.Icon ? undefined : size === Size.Wide ? 312 : 230,
      },
      (user) => callbacks.current.onSuccess?.(user),
      (error) => callbacks.current.onError?.(error),
    );
  }, [active, color, size]);

  return active ? <div ref={host} /> : null;
}

GoogleSigninButton.Color = Color;
GoogleSigninButton.Size = Size;
