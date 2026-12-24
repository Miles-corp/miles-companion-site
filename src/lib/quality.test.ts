import { describe, expect, it } from "vitest";
import {
  QUALITY_PROFILES,
  QualityMonitor,
  estimateQuality,
  parseQualityOverride,
} from "./quality";
import type { QualityEnvironment } from "./quality";

function env(overrides: Partial<QualityEnvironment> = {}): QualityEnvironment {
  return {
    reducedMotion: false,
    webgl: true,
    webgl2: true,
    renderer: "ANGLE (Apple, Apple M2, Metal)",
    hardwareConcurrency: 8,
    deviceMemory: 8,
    saveData: false,
    coarsePointer: false,
    dpr: 2,
    screenArea: 1920 * 1080,
    ...overrides,
  };
}

describe("estimateQuality", () => {
  it("passe en statique si le mouvement est réduit", () => {
    expect(estimateQuality(env({ reducedMotion: true }))).toEqual({
      mode: "static",
      reason: "reduced-motion",
    });
  });

  it("passe en statique sans WebGL", () => {
    expect(estimateQuality(env({ webgl: false, webgl2: false, renderer: "" }))).toEqual({
      mode: "static",
      reason: "no-webgl",
    });
  });

  it("classe WebGL1 seul en niveau 3", () => {
    expect(estimateQuality(env({ webgl2: false }))).toEqual({ mode: 3, reason: "webgl1" });
  });

  it("classe un rendu logiciel en niveau 3", () => {
    expect(
      estimateQuality(env({ renderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))" })),
    ).toEqual({ mode: 3, reason: "software-renderer" });
  });

  it("classe l'économie de données en niveau 3", () => {
    expect(estimateQuality(env({ saveData: true }))).toEqual({ mode: 3, reason: "save-data" });
  });

  it("choisit le niveau 1 pour un ordinateur confortable", () => {
    expect(estimateQuality(env())).toEqual({ mode: 1, reason: "capable" });
  });

  it("choisit le niveau 1 sans deviceMemory si les autres indices sont forts", () => {
    expect(estimateQuality(env({ deviceMemory: null }))).toEqual({ mode: 1, reason: "capable" });
  });

  it("ne choisit pas le niveau 1 quand les informations manquent", () => {
    expect(
      estimateQuality(env({ hardwareConcurrency: null, deviceMemory: null, screenArea: 0 })),
    ).toEqual({ mode: 2, reason: "balanced" });
  });

  it("choisit le niveau 2 pour un ordinateur modeste", () => {
    expect(estimateQuality(env({ hardwareConcurrency: 4, deviceMemory: 8 }))).toEqual({
      mode: 2,
      reason: "balanced",
    });
  });

  it("choisit le niveau 2 pour une tablette récente", () => {
    expect(
      estimateQuality(env({ coarsePointer: true, deviceMemory: 4, screenArea: 820 * 1180 })),
    ).toEqual({ mode: 2, reason: "balanced" });
  });

  it("choisit le niveau 3 pour un petit appareil peu puissant", () => {
    expect(
      estimateQuality(
        env({
          coarsePointer: true,
          hardwareConcurrency: 4,
          deviceMemory: 2,
          screenArea: 360 * 740,
        }),
      ),
    ).toEqual({ mode: 3, reason: "modest" });
  });
});

describe("QUALITY_PROFILES", () => {
  it("garde la rotation autonome lente aux trois niveaux", () => {
    expect(QUALITY_PROFILES[1].idleRotation).toBe(true);
    expect(QUALITY_PROFILES[2].idleRotation).toBe(true);
    expect(QUALITY_PROFILES[3].idleRotation).toBe(true);
  });
});

describe("parseQualityOverride", () => {
  it("lit les niveaux et le mode statique", () => {
    expect(parseQualityOverride("?quality=1")).toBe(1);
    expect(parseQualityOverride("?quality=2")).toBe(2);
    expect(parseQualityOverride("?quality=3")).toBe(3);
    expect(parseQualityOverride("?quality=static")).toBe("static");
  });

  it("ignore une valeur inconnue ou absente", () => {
    expect(parseQualityOverride("")).toBeNull();
    expect(parseQualityOverride("?quality=4")).toBeNull();
    expect(parseQualityOverride("?quality=ultra")).toBeNull();
  });
});

describe("QualityMonitor", () => {
  const fast = 16;
  const slow1 = QUALITY_PROFILES[1].frameBudgetMs + 10;
  const slow2 = QUALITY_PROFILES[2].frameBudgetMs + 10;
  const slow3 = QUALITY_PROFILES[3].frameBudgetMs + 10;

  function feed(monitor: QualityMonitor, count: number, dt: number) {
    let change = null;
    for (let index = 0; index < count; index += 1) {
      const result = monitor.noteFrame(dt);
      if (result !== null) change = result;
    }
    return change;
  }

  it("ne change rien avec des images rapides", () => {
    const monitor = new QualityMonitor(1);
    expect(feed(monitor, 600, fast)).toBeNull();
    expect(monitor.current).toBe(1);
  });

  it("ignore les images de préchauffage après le chargement", () => {
    const monitor = new QualityMonitor(1);
    monitor.pause(); // appelé au chargement du modèle, comme dans BoxStage
    expect(feed(monitor, 120, slow1)).toBeNull();
    expect(monitor.current).toBe(1);
    expect(feed(monitor, 119, slow1)).toBeNull();
    expect(monitor.noteFrame(slow1)).toBe(2);
  });

  it("descend d'un seul niveau après deux fenêtres lentes", () => {
    const monitor = new QualityMonitor(1);
    expect(feed(monitor, 119, slow1)).toBeNull();
    expect(monitor.noteFrame(slow1)).toBe(2);
    expect(monitor.current).toBe(2);
  });

  it("ne descend pas après une seule fenêtre lente", () => {
    const monitor = new QualityMonitor(1);
    expect(feed(monitor, 60, slow1)).toBeNull();
    expect(feed(monitor, 60, fast)).toBeNull();
    expect(monitor.current).toBe(1);
  });

  it("ignore les images après une pause", () => {
    const monitor = new QualityMonitor(1);
    monitor.pause();
    expect(feed(monitor, 120, slow1)).toBeNull();
    expect(feed(monitor, 119, slow1)).toBeNull();
    expect(monitor.noteFrame(slow1)).toBe(2);
  });

  it("ignore les interruptions supérieures à 250 ms", () => {
    const monitor = new QualityMonitor(1);
    expect(feed(monitor, 300, 400)).toBeNull();
    expect(monitor.current).toBe(1);
  });

  it("descend 1 → 2 → 3 puis passe en statique", () => {
    const monitor = new QualityMonitor(1);
    expect(feed(monitor, 120, slow1)).toBe(2);
    expect(feed(monitor, 120, slow2)).toBeNull(); // préchauffage après changement
    expect(feed(monitor, 120, slow2)).toBe(3);
    expect(feed(monitor, 120, slow3)).toBeNull(); // préchauffage après changement
    expect(feed(monitor, 120, slow3)).toBe("static");
    expect(monitor.current).toBe(3);
  });

  it("ne remonte jamais automatiquement", () => {
    const monitor = new QualityMonitor(2);
    expect(feed(monitor, 600, fast)).toBeNull();
    expect(monitor.current).toBe(2);
  });
});
