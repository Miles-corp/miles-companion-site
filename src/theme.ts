export type ThemePreference = "light" | "dark" | "auto";
export type ResolvedTheme = "light" | "dark";

export function systemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** « auto » (ou inconnu) suit le système ; un choix explicite gagne. */
export function resolveTheme(preference: string | undefined | null): ResolvedTheme {
  if (preference === "light" || preference === "dark") return preference;
  return systemTheme();
}
