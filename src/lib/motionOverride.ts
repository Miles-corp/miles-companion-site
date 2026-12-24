/**
 * MILES est une expérience cinématique animée : les animations (rideau, boîtier
 * 3D, révélations au scroll, effets React Bits) s'exécutent par défaut même si
 * le système signale « animations réduites » (ce qui rendait le site statique
 * sur certains postes Windows).
 *
 * Un bouton manuel dans l'en-tête permet de basculer en mode « animations
 * réduites » : le choix est stocké dans localStorage("miles-motion") et
 * appliqué au rechargement (data-motion="reduce" sur <html> + matchMedia).
 */
export const MOTION_STORAGE_KEY = "miles-motion";

function manualReduce(): boolean {
  try {
    return window.localStorage.getItem(MOTION_STORAGE_KEY) === "reduce";
  } catch {
    return false;
  }
}

type MatchMedia = typeof window.matchMedia;

if (typeof window !== "undefined") {
  const reduced = manualReduce();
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
