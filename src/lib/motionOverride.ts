/**
 * MILES - préférence de mouvement.
 *
 * Règle d'accessibilité : par défaut on respecte le réglage système
 * `prefers-reduced-motion` (si le système demande une réduction, les
 * animations sont réduites). L'utilisateur peut forcer un choix explicite
 * avec le bouton « Animations » de l'en-tête : le choix est stocké dans
 * localStorage("miles-motion") ("reduce" ou "full") et appliqué au
 * rechargement via data-motion sur <html> et le patch matchMedia.
 */
export const MOTION_STORAGE_KEY = "miles-motion";

export type MotionPreference = "reduce" | "full" | null;

export function storedMotionPreference(): MotionPreference {
  try {
    const value = window.localStorage.getItem(MOTION_STORAGE_KEY);
    return value === "reduce" || value === "full" ? value : null;
  } catch {
    return null;
  }
}

function systemPrefersReduced(): boolean {
  try {
    return typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  } catch {
    return false;
  }
}

type MatchMedia = typeof window.matchMedia;

if (typeof window !== "undefined") {
  const stored = storedMotionPreference();
  const reduced = stored === "reduce" || (stored !== "full" && systemPrefersReduced());
  document.documentElement.dataset.motion = reduced ? "reduce" : "full";
  if (typeof window.matchMedia === "function") {
    const native = window.matchMedia.bind(window);
    window.matchMedia = ((query: string) => {
      if (/prefers-reduced-motion\s*:\s*(reduce|no-preference)/i.test(query)) {
        const asksReduce = /reduce/i.test(query);
        return {
          matches: reduced ? asksReduce : !asksReduce,
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        } as unknown as MediaQueryList;
      }
      return native(query);
    }) as MatchMedia;
  }
}
