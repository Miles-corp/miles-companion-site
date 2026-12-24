import type { CSSProperties } from "react";

/**
 * Tokens partagés du mouvement (CSS et JavaScript).
 *
 * Une seule source pour les durées, les courbes, les distances, les décalages
 * et les seuils de défilement : les feuilles de style lisent les variables
 * `--m-*` posées sur `<main>` par `motionStyle()`, les scripts importent
 * directement `MOTION`.
 */
export const MOTION = {
  ease: {
    /** Décélération franche, courbe des pages produit Apple. */
    out: "cubic-bezier(0.16, 1, 0.3, 1)",
    inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
    soft: "cubic-bezier(0.22, 0.61, 0.36, 1)",
  },
  duration: {
    fast: 260,
    medium: 520,
    slow: 900,
    step: 900,
    reveal: 1500,
    hero: 1350,
    stage: 1650,
  },
  /** Décalage entre blocs frères lors des révélations (ms). */
  stagger: 130,
  reveal: {
    distance: 64,
    titleDistance: 84,
    titleScale: 0.93,
    scale: 0.94,
  },
  hero: {
    distance: 48,
    titleDistance: 64,
    titleScale: 0.96,
    delay: { eyebrow: 40, title1: 140, title2: 260, lead: 420, actions: 540, stage: 620 },
  },
  scroll: {
    /** Amplitude de rotation du boîtier 3D liée au défilement (± radians). */
    boxYawRange: 0.8,
    /** Vitesse de lissage de la rotation 3D (1/s). */
    boxYawLerp: 4.5,
    /** Vitesse de lissage de la progression du moment collant (1/s). */
    showcaseLerp: 9,
    /** Zoom progressif des rendus studio pendant le moment collant. */
    renderZoom: 0.1,
    /** Amplitude de parallaxe verticale des rendus studio (px). */
    renderParallaxPx: 16,
  },
  showcase: {
    steps: 3,
    /** Hauteur de l'en-tête collante au-dessus du moment scrollytelling (px). */
    topOffset: 52,
  },
} as const;

/** Variables CSS dérivées des tokens, posées sur `<main class="mp">`. */
export const MOTION_CSS_VARS: Record<string, string> = {
  "--m-ease-out": MOTION.ease.out,
  "--m-ease-in-out": MOTION.ease.inOut,
  "--m-ease-soft": MOTION.ease.soft,
  "--m-dur-fast": `${MOTION.duration.fast}ms`,
  "--m-dur-medium": `${MOTION.duration.medium}ms`,
  "--m-dur-slow": `${MOTION.duration.slow}ms`,
  "--m-dur-step": `${MOTION.duration.step}ms`,
  "--m-dur-reveal": `${MOTION.duration.reveal}ms`,
  "--m-dur-hero": `${MOTION.duration.hero}ms`,
  "--m-dur-stage": `${MOTION.duration.stage}ms`,
  "--m-stagger": `${MOTION.stagger}ms`,
  "--m-reveal-distance": `${MOTION.reveal.distance}px`,
  "--m-reveal-title-distance": `${MOTION.reveal.titleDistance}px`,
  "--m-reveal-title-scale": String(MOTION.reveal.titleScale),
  "--m-reveal-scale": String(MOTION.reveal.scale),
  "--m-hero-distance": `${MOTION.hero.distance}px`,
  "--m-hero-title-distance": `${MOTION.hero.titleDistance}px`,
  "--m-hero-title-scale": String(MOTION.hero.titleScale),
  "--m-hero-delay-eyebrow": `${MOTION.hero.delay.eyebrow}ms`,
  "--m-hero-delay-title1": `${MOTION.hero.delay.title1}ms`,
  "--m-hero-delay-title2": `${MOTION.hero.delay.title2}ms`,
  "--m-hero-delay-lead": `${MOTION.hero.delay.lead}ms`,
  "--m-hero-delay-actions": `${MOTION.hero.delay.actions}ms`,
  "--m-hero-delay-stage": `${MOTION.hero.delay.stage}ms`,
  "--m-show-top": `${MOTION.showcase.topOffset}px`,
  "--m-show-zoom": String(MOTION.scroll.renderZoom),
  "--m-show-parallax": `${-MOTION.scroll.renderParallaxPx}px`,
};

export function motionStyle(): CSSProperties {
  return MOTION_CSS_VARS as CSSProperties;
}

/** Progression bornée entre 0 et 1 (une valeur non finie donne 0). */
export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Étape active (0..steps-1) pour une progression de 0 à 1. */
export function stepIndexForProgress(
  progress: number,
  steps: number = MOTION.showcase.steps,
): number {
  if (steps <= 1) return 0;
  return Math.min(steps - 1, Math.floor(clamp01(progress) * steps));
}

/**
 * Progression d'une section collante :
 * 0 quand le haut de la piste atteint le haut collant, 1 quand la piste est
 * parcourue (hauteur de piste moins hauteur de l'élément collant).
 */
export function stickyProgress(
  trackTop: number,
  trackHeight: number,
  pinnedHeight: number,
  topOffset: number = 0,
): number {
  const travel = trackHeight - pinnedHeight;
  if (travel <= 0) return 1;
  return clamp01((topOffset - trackTop) / travel);
}

/** Progression d'un élément dans la fenêtre : 0 en bas, 1 sorti par le haut. */
export function elementProgress(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
): number {
  const span = viewportHeight + rectHeight;
  if (span <= 0) return 0;
  return clamp01((viewportHeight - rectTop) / span);
}

/** Lissage exponentiel indépendant du nombre d'images par seconde. */
export function damp(current: number, target: number, speed: number, dtSeconds: number): number {
  const t = Math.min(1, Math.max(0, 1 - Math.exp(-speed * dtSeconds)));
  return current + (target - current) * t;
}
