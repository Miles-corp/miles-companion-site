/**
 * Utilitaires déterministes pour l'univers cinématique 2D (halo, poussières,
 * rubans lumineux). Aucune dépendance, aucun aléa global : le rendu reste
 * stable entre les images et testable hors navigateur.
 */

export interface Particle {
  x: number;
  y: number;
  radius: number;
  depth: number;
  phase: number;
  speed: number;
  tone: 0 | 1 | 2;
}

export interface RibbonPoint {
  x: number;
  y: number;
}

/** PRNG déterministe (mulberry32) pour des scènes reproductibles. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function createParticles(count: number, seed = 20261221): Particle[] {
  const random = seededRandom(seed);
  const safeCount = Math.max(0, Math.min(240, Math.floor(count)));
  return Array.from({ length: safeCount }, () => ({
    x: random(),
    y: random(),
    radius: 0.35 + random() * 1.75,
    depth: 0.2 + random() * 0.8,
    phase: random() * Math.PI * 2,
    speed: 0.12 + random() * 0.5,
    tone: Math.floor(random() * 3) as 0 | 1 | 2,
  }));
}

export function particleCountForWidth(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 40;
  if (width < 640) return 46;
  if (width < 1100) return 72;
  return 110;
}

/** Courbe de ruban lumineux : points répartis sur une nappe sinusoïdale. */
export function ribbonPoints(
  width: number,
  height: number,
  offset: number,
  amplitude: number,
  segments = 28,
): RibbonPoint[] {
  const points: RibbonPoint[] = [];
  const count = Math.max(2, Math.min(64, Math.floor(segments)));
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const x = -width * 0.1 + t * width * 1.2;
    const wave = Math.sin(t * Math.PI * 2.1 + offset) * amplitude;
    const secondary = Math.sin(t * Math.PI * 4.7 + offset * 1.7) * amplitude * 0.28;
    const y = height * 0.5 + wave + secondary;
    points.push({ x, y });
  }
  return points;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/** Progression de lecture (0 en haut, 1 en bas), bornée. */
export function scrollProgress(scrollY: number, scrollHeight: number, viewport: number): number {
  const max = scrollHeight - viewport;
  if (!Number.isFinite(max) || max <= 0) return 0;
  return clamp01(scrollY / max);
}
