"use client";

import { useEffect } from "react";
import useThemeStore from "@/store/themeStore";

/** Initializes the persisted theme on mount and reacts to system changes when theme === "system". */
export function ThemeProvider({ children }) {
  const theme = useThemeStore((s) => s.theme);
  const initTheme = useThemeStore((s) => s.initTheme);

  useEffect(() => {
    initTheme();
  }, [initTheme]);

  useEffect(() => {
    if (theme !== "system" || typeof window === "undefined") return undefined;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => initTheme();
    media.addEventListener("change", handler);
    return () => media.removeEventListener("change", handler);
  }, [theme, initTheme]);

  return children;
}
