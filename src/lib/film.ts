/**
 * Moteur du film public MILES : Lenis (défilement inertiel) + GSAP
 * ScrollTrigger, et cinématique pure du boîtier 3D piloté au défilement.
 *
 * Aucune ressource distante : GSAP et Lenis sont installés localement et
 * bundlés avec le site. Le mouvement réduit désactive tout (Lenis, scrub,
 * épinglage) et laisse les contenus dans leur état lisible.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

export { gsap, ScrollTrigger };

let registered = false;

/** Enregistre ScrollTrigger une seule fois et retourne les deux objets. */
export function registerFilm(): { gsap: typeof gsap; ScrollTrigger: typeof ScrollTrigger } {
  if (!registered) {
    gsap.registerPlugin(ScrollTrigger);
    registered = true;
  }
  return { gsap, ScrollTrigger };
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

let activeLenis: Lenis | null = null;

export function getLenis(): Lenis | null {
  return activeLenis;
}

export interface FilmScrollOptions {
  /** Démarre le défilement inertiel seulement quand `enabled` est vrai. */
  enabled: boolean;
}

/**
 * Démarre Lenis + la boucle GSAP ; à appeler dans un `useEffect` et à
 * nettoyer avec la fonction retournée. Sans mouvement réduit uniquement.
 */
export function startFilmScroll({ enabled }: FilmScrollOptions): () => void {
  if (!enabled || typeof window === "undefined") return () => {};
  if (prefersReducedMotion()) return () => {};

  const { gsap: g, ScrollTrigger: st } = registerFilm();
  const lenis = new Lenis({
    lerp: 0.085,
    wheelMultiplier: 0.95,
    smoothWheel: true,
    syncTouch: false,
    autoRaf: false,
    anchors: { offset: -64, duration: 1.15 },
  });
  activeLenis = lenis;

  const onScroll = () => st.update();
  lenis.on("scroll", onScroll);
  const tick = (time: number) => {
    lenis.raf(time * 1000);
  };
  g.ticker.add(tick);
  g.ticker.lagSmoothing(0);

  // Les hauteurs (film du boîtier, épinglages) sont connues après le montage.
  const refreshTimer = window.setTimeout(() => st.refresh(), 120);

  return () => {
    window.clearTimeout(refreshTimer);
    g.ticker.remove(tick);
    lenis.off("scroll", onScroll);
    lenis.destroy();
    if (activeLenis === lenis) activeLenis = null;
    st.refresh();
  };
}

/** Défilement fluide vers un élément (Lenis si actif, natif sinon). */
export function scrollToElement(target: HTMLElement | string, offset = -64): void {
  const element =
    typeof target === "string"
      ? document.getElementById(target.replace(/^#/, ""))
      : target;
  if (!element) return;
  const lenis = getLenis();
  if (lenis) {
    lenis.scrollTo(element, { offset, duration: 1.25 });
    return;
  }
  const reduce = prefersReducedMotion();
  element.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

/** Bornes et lissage utilisés par la cinématique du boîtier. */
export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function smoothStep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Pose complète du boîtier pour une progression de défilement 0..1. */
export interface FilmPose {
  /** Angle horizontal de la caméra (radians). */
  azimuth: number;
  /** Angle vertical de la caméra (radians). */
  elevation: number;
  /** Facteur de distance caméra (1 = cadrage héros). */
  distance: number;
  /** Rotation propre du boîtier (radians). */
  yaw: number;
  /** Levée du couvercle, en multiples de la hauteur du boîtier. */
  lidLift: number;
  /** Décalage latéral du couvercle, en multiples de la largeur du boîtier. */
  lidOffsetX: number;
  /** Inclinaison du couvercle (radians). */
  lidTilt: number;
  /** Intensité relative de la lumière de contour bleue. */
  rim: number;
  /** Étape de légende active (0 à 2). */
  step: number;
}

export const FILM_STEPS = 3;

/**
 * Cinématique en quatre temps :
 * 1. approche du boîtier fermé ; 2. le couvercle se soulève et s'incline ;
 * 3. vue éclatée, couvercle déporté, caméra qui tourne ;
 * 4. remontage et retour au cadrage héros.
 */
export function filmPose(progress: number): FilmPose {
  const p = clamp01(progress);
  const a = smoothStep(0, 0.28, p);
  const b = smoothStep(0.28, 0.58, p);
  const c = smoothStep(0.58, 0.82, p);
  const d = smoothStep(0.82, 1, p);

  let azimuth = mix(0.52, 1.08, a);
  azimuth = mix(azimuth, 0.35, b);
  azimuth = mix(azimuth, -0.35, c);
  azimuth = mix(azimuth, 0.52, d);

  let elevation = mix(0.34, 0.48, a);
  elevation = mix(elevation, 0.62, b);
  elevation = mix(elevation, 0.4, c);
  elevation = mix(elevation, 0.34, d);

  let distance = mix(0.98, 0.84, a);
  distance = mix(distance, 0.78, b);
  distance = mix(distance, 0.94, c);
  distance = mix(distance, 0.98, d);

  let yaw = mix(0, 0.5, a);
  yaw = mix(yaw, 1.05, b);
  yaw = mix(yaw, 1.55, c);
  yaw = mix(yaw, Math.PI * 2, d);

  let lidLift = mix(0, 1.32, b);
  lidLift = mix(lidLift, 1.56, c);
  lidLift = mix(lidLift, 0, d);

  let lidOffsetX = mix(0, 0.08, b);
  lidOffsetX = mix(lidOffsetX, 0.54, c);
  lidOffsetX = mix(lidOffsetX, 0, d);

  let lidTilt = mix(0, 0.25, b);
  lidTilt = mix(lidTilt, 0.46, c);
  lidTilt = mix(lidTilt, 0, d);

  let rim = mix(0.55, 0.95, a);
  rim = mix(rim, 1.45, b);
  rim = mix(rim, 1.1, c);
  rim = mix(rim, 0.55, d);

  const step = p < 0.3 ? 0 : p < 0.6 ? 1 : 2;

  return { azimuth, elevation, distance, yaw, lidLift, lidOffsetX, lidTilt, rim, step };
}
