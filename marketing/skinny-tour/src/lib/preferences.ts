// Display preferences: theme and text size. Stored in the browser only (UI-only app).
export const THEMES = ["system", "light", "dark"] as const;
export type ThemeChoice = (typeof THEMES)[number];

export const FONT_SIZES = ["md", "lg", "xl"] as const;
export type FontSizeChoice = (typeof FONT_SIZES)[number];

export const THEME_KEY = "sspt-theme";
export const FONT_SIZE_KEY = "sspt-font-size";

export function parseTheme(value: unknown): ThemeChoice {
  return THEMES.find((t) => t === value) ?? "system";
}

export function parseFontSize(value: unknown): FontSizeChoice {
  return FONT_SIZES.find((f) => f === value) ?? "md";
}

/** Whether the dark palette applies for a choice, given the device setting. */
export function resolvesDark(choice: ThemeChoice, systemPrefersDark: boolean): boolean {
  return choice === "dark" || (choice === "system" && systemPrefersDark);
}

// Runs in <head> before first paint so the saved theme and text size never flash.
export const PREFERENCES_SCRIPT = `(function(){try{var d=document.documentElement;var t=localStorage.getItem("${THEME_KEY}")||"system";var dark=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);d.classList.toggle("dark",dark);var f=localStorage.getItem("${FONT_SIZE_KEY}");if(f==="lg"||f==="xl")d.setAttribute("data-font-size",f)}catch(e){}})()`;
