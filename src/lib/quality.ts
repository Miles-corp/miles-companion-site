/**
 * Qualité graphique adaptative de la scène 3D (phase 7).
 *
 * Trois niveaux — 1 maximale, 2 équilibrée, 3 légère — et un repli statique.
 * La détection est locale et progressive : WebGL/WebGL2, rendu logiciel,
 * indices matériels (cœurs, mémoire, pointeur, écran, économie de données),
 * puis mesure des images réelles de la scène. Aucune permission, aucune
 * collecte, aucune transmission, aucun stockage.
 *
 * Les budgets par image sont des points de départ mesurés sur la scène réelle
 * (voir docs/MILES-WEBSITE-DESIGN/IMPLEMENTATION/PHASE-7/RAPPORT-PHASE-7.md) :
 * ils servent à détecter un appareil trop lent, jamais à classer un appareil
 * par sa marque.
 */

export type QualityLevel = 1 | 2 | 3;
export type QualityMode = QualityLevel | "static";

export interface QualityProfile {
  level: QualityLevel;
  label: string;
  /** Plafond de densité de pixels (devicePixelRatio). */
  dprCap: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  /** Parallaxe de caméra au pointeur (pointeur fin uniquement). */
  pointerParallax: boolean;
  /** Rotation autonome lente au repos (tous les niveaux ; coupée en pause ou mouvement réduit). */
  idleRotation: boolean;
  /** Budget moyen par image au-delà duquel le niveau est jugé trop lourd (ms). */
  frameBudgetMs: number;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  1: {
    level: 1,
    label: "maximale",
    dprCap: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    pointerParallax: true,
    idleRotation: true,
    frameBudgetMs: 22,
  },
  2: {
    level: 2,
    label: "équilibrée",
    dprCap: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 512,
    pointerParallax: false,
    idleRotation: true,
    frameBudgetMs: 30,
  },
  3: {
    level: 3,
    label: "légère",
    dprCap: 1.25,
    antialias: false,
    shadows: false,
    shadowMapSize: 256,
    pointerParallax: false,
    idleRotation: true,
    frameBudgetMs: 42,
  },
};

export const QUALITY_MONITOR_DEFAULTS = {
  /** Images mesurées par fenêtre (≈ 1 s à 60 i/s). */
  windowFrames: 60,
  /** Fenêtres lentes consécutives avant de descendre d'un niveau. */
  slowWindows: 2,
  /** Images ignorées après un changement (reprise, redimensionnement, niveau). */
  cooldownFrames: 120,
  /** Au-delà, l'image est une interruption (onglet caché, à-coup) et non une mesure. */
  maxFrameMs: 250,
} as const;

export interface WebglSupport {
  webgl: boolean;
  webgl2: boolean;
  renderer: string;
}

export interface QualityEnvironment extends WebglSupport {
  reducedMotion: boolean;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  saveData: boolean;
  coarsePointer: boolean;
  dpr: number;
  screenArea: number;
}

export interface QualityEstimate {
  mode: QualityMode;
  reason: string;
}

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function rendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    if (debug) {
      const value = gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
      if (typeof value === "string" && value) return value;
    }
    const value = gl.getParameter(gl.RENDERER);
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

/**
 * Teste WebGL sur un canvas jetable, puis libère aussitôt le contexte pour ne
 * pas consommer une des places limitées du navigateur.
 */
export function readWebglSupport(doc: Document = document): WebglSupport {
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = doc.createElement("canvas");
    const gl2 = canvas.getContext("webgl2");
    if (gl2) {
      const renderer = rendererName(gl2);
      gl2.getExtension("WEBGL_lose_context")?.loseContext();
      return { webgl: true, webgl2: true, renderer };
    }
    const gl = (canvas.getContext("webgl") ??
      canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (gl) {
      const renderer = rendererName(gl);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return { webgl: true, webgl2: false, renderer };
    }
  } catch {
    /* contexte refusé : traité comme indisponible */
  }
  return { webgl: false, webgl2: false, renderer: "" };
}

/** Lit les indices locaux, sans permission ni appel réseau. */
export function readQualityEnvironment(
  reducedMotion: boolean,
  support: WebglSupport = readWebglSupport(),
  nav: Navigator = navigator,
  win: Window = window,
): QualityEnvironment {
  const connection = (nav as Navigator & { connection?: { saveData?: boolean } }).connection;
  const memory = (nav as Navigator & { deviceMemory?: number }).deviceMemory;
  const coarsePointer =
    typeof win.matchMedia === "function" ? win.matchMedia("(pointer: coarse)").matches : false;
  return {
    ...support,
    reducedMotion,
    hardwareConcurrency:
      typeof nav.hardwareConcurrency === "number" ? nav.hardwareConcurrency : null,
    deviceMemory: typeof memory === "number" ? memory : null,
    saveData: connection?.saveData === true,
    coarsePointer,
    dpr: win.devicePixelRatio || 1,
    screenArea: (win.screen?.width || 0) * (win.screen?.height || 0),
  };
}

/**
 * Estimation initiale, volontairement prudente :
 * - mouvement réduit ou aucun WebGL → statique ;
 * - WebGL1 seulement, rendu logiciel ou économie de données → niveau 3 ;
 * - indice insuffisant ou information manquante → jamais niveau 1 par défaut ;
 * - appareil confortable (WebGL2, pointeur fin, ≥ 8 cœurs, écran large) → niveau 1.
 */
export function estimateQuality(env: QualityEnvironment): QualityEstimate {
  if (env.reducedMotion) return { mode: "static", reason: "reduced-motion" };
  if (!env.webgl && !env.webgl2) return { mode: "static", reason: "no-webgl" };
  if (!env.webgl2) return { mode: 3, reason: "webgl1" };
  if (SOFTWARE_RENDERER.test(env.renderer)) return { mode: 3, reason: "software-renderer" };
  if (env.saveData) return { mode: 3, reason: "save-data" };

  let score = 2; // WebGL2 disponible
  score += env.coarsePointer ? -1 : 1;
  if (env.hardwareConcurrency !== null) {
    if (env.hardwareConcurrency >= 8) score += 2;
    else if (env.hardwareConcurrency < 4) score -= 2;
  }
  if (env.deviceMemory !== null) {
    if (env.deviceMemory >= 8) score += 1;
    else if (env.deviceMemory < 4) score -= 2;
  }
  if (env.screenArea > 0 && env.screenArea < 280_000) score -= 1;

  if (score >= 5) return { mode: 1, reason: "capable" };
  if (score >= 2) return { mode: 2, reason: "balanced" };
  return { mode: 3, reason: "modest" };
}

/** Surcharge de diagnostic : `?quality=1`, `2`, `3` ou `static`. */
export function parseQualityOverride(search: string): QualityMode | null {
  const value = new URLSearchParams(search).get("quality");
  if (value === "1") return 1;
  if (value === "2") return 2;
  if (value === "3") return 3;
  if (value === "static") return "static";
  return null;
}

/**
 * Surveille les images réelles de la scène et descend d'un seul niveau à la
 * fois quand deux fenêtres consécutives dépassent le budget du niveau courant.
 * Au niveau 3, une nouvelle fenêtre lente déclenche le mode statique.
 * Aucune remontée automatique : pas d'oscillation.
 */
export class QualityMonitor {
  private level: QualityLevel;
  private readonly options: Required<QualityMonitorOptions>;
  private frames = 0;
  private total = 0;
  private slowWindows = 0;
  private cooldown = 0;

  constructor(level: QualityLevel, options: QualityMonitorOptions = {}) {
    this.level = level;
    this.options = { ...QUALITY_MONITOR_DEFAULTS, ...options };
  }

  get current(): QualityLevel {
    return this.level;
  }

  /** Ignore les prochaines images (reprise après pause, redimensionnement). */
  pause(): void {
    this.frames = 0;
    this.total = 0;
    this.slowWindows = 0;
    this.cooldown = this.options.cooldownFrames;
  }

  /** Ajoute une image mesurée ; renvoie le nouveau mode s'il change. */
  noteFrame(dtMs: number): QualityMode | null {
    if (this.cooldown > 0) {
      this.cooldown -= 1;
      return null;
    }
    if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > this.options.maxFrameMs) return null;
    this.frames += 1;
    this.total += dtMs;
    if (this.frames < this.options.windowFrames) return null;

    const average = this.total / this.frames;
    this.frames = 0;
    this.total = 0;
    if (average <= QUALITY_PROFILES[this.level].frameBudgetMs) {
      this.slowWindows = 0;
      return null;
    }
    this.slowWindows += 1;
    if (this.slowWindows < this.options.slowWindows) return null;

    this.slowWindows = 0;
    this.cooldown = this.options.cooldownFrames;
    if (this.level === 3) return "static";
    this.level = (this.level + 1) as QualityLevel;
    return this.level;
  }
}

export interface QualityMonitorOptions {
  windowFrames?: number;
  slowWindows?: number;
  cooldownFrames?: number;
  maxFrameMs?: number;
}
