import { gsap } from "gsap";

/**
 * Quand la page n'est plus visible (onglet masqué, fenêtre réduite), on met
 * les animations en pause — sans les désactiver ni les réinitialiser — et on
 * les reprend exactement au retour. Les CSS animations sont pausées via
 * `html[data-page-hidden="true"]` et le son par Soundtrack.
 */
let installed = false;

export function installPageVisibilityPause(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  const apply = () => {
    const hidden = document.hidden;
    document.documentElement.dataset.pageHidden = hidden ? "true" : "false";
    try {
      if (hidden) {
        gsap.globalTimeline.pause();
      } else {
        gsap.globalTimeline.resume();
      }
    } catch {
      /* GSAP indisponible */
    }
    window.dispatchEvent(new CustomEvent("miles:visibility", { detail: { hidden } }));
  };
  document.addEventListener("visibilitychange", apply);
  apply();
}
