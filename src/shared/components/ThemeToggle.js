"use client";

import { useEffect, useState } from "react";
import useThemeStore from "@/store/themeStore";
import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

/** 40px icon control / 44px effective hit area. DESIGN.md 6.1. */
export default function ThemeToggle({ className }) {
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  // Read the real applied class after mount only: the server never knows
  // the persisted theme, and the pre-paint boot script in layout.js already
  // applied it before hydration, so reading `document` during render (server
  // always sees false) would mismatch the client's first paint.
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, [theme]);

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={`Theme: ${theme}`}
      className={cn(
        "hit-target grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]",
        className
      )}
    >
      <Icon name={isDark ? "light_mode" : "dark_mode"} size={20} />
    </button>
  );
}
