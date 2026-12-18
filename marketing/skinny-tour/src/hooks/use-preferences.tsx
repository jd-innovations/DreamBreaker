import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  FONT_SIZE_KEY,
  THEME_KEY,
  parseFontSize,
  parseTheme,
  resolvesDark,
  type FontSizeChoice,
  type ThemeChoice,
} from "@/lib/preferences";

type Preferences = {
  theme: ThemeChoice;
  fontSize: FontSizeChoice;
  setTheme: (theme: ThemeChoice) => void;
  setFontSize: (size: FontSizeChoice) => void;
};

const PreferencesContext = createContext<Preferences | null>(null);

function applyTheme(theme: ThemeChoice) {
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", resolvesDark(theme, systemDark));
}

function applyFontSize(size: FontSizeChoice) {
  if (size === "md") document.documentElement.removeAttribute("data-font-size");
  else document.documentElement.setAttribute("data-font-size", size);
}

function store(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private browsing: the choice still applies for this visit.
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>("system");
  const [fontSize, setFontSizeState] = useState<FontSizeChoice>("md");

  useEffect(() => {
    // Marks the page as interactive (used by browser checks).
    document.documentElement.setAttribute("data-ready", "true");
    try {
      setThemeState(parseTheme(window.localStorage.getItem(THEME_KEY)));
      setFontSizeState(parseFontSize(window.localStorage.getItem(FONT_SIZE_KEY)));
    } catch {
      // Keep defaults.
    }
  }, []);

  // Follow the device while "system" is selected.
  useEffect(() => {
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  const setTheme = useCallback((next: ThemeChoice) => {
    setThemeState(next);
    applyTheme(next);
    store(THEME_KEY, next);
  }, []);

  const setFontSize = useCallback((next: FontSizeChoice) => {
    setFontSizeState(next);
    applyFontSize(next);
    store(FONT_SIZE_KEY, next);
  }, []);

  const value = useMemo(
    () => ({ theme, fontSize, setTheme, setFontSize }),
    [theme, fontSize, setTheme, setFontSize],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("usePreferences must be used inside PreferencesProvider");
  return value;
}
