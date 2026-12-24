import { describe, expect, it } from "vitest";
import {
  MOTION,
  MOTION_CSS_VARS,
  clamp01,
  damp,
  elementProgress,
  motionStyle,
  stepIndexForProgress,
  stickyProgress,
} from "./motionTokens";

describe("tokens de mouvement", () => {
  it("expose les durées, courbes et décalages dans les variables CSS", () => {
    expect(MOTION_CSS_VARS["--m-ease-out"]).toBe(MOTION.ease.out);
    expect(MOTION_CSS_VARS["--m-dur-reveal"]).toBe(`${MOTION.duration.reveal}ms`);
    expect(MOTION_CSS_VARS["--m-dur-step"]).toBe(`${MOTION.duration.step}ms`);
    expect(MOTION_CSS_VARS["--m-stagger"]).toBe(`${MOTION.stagger}ms`);
    expect(Object.keys(motionStyle()).length).toBe(Object.keys(MOTION_CSS_VARS).length);
  });

  it("garde des durées positives et des courbes de Bézier", () => {
    for (const value of Object.values(MOTION.duration)) {
      expect(value).toBeGreaterThan(0);
    }
    for (const value of Object.values(MOTION.ease)) {
      expect(value.startsWith("cubic-bezier(")).toBe(true);
    }
  });
});

describe("clamp01", () => {
  it("borne les valeurs et neutralise les valeurs non finies", () => {
    expect(clamp01(-2)).toBe(0);
    expect(clamp01(0.42)).toBe(0.42);
    expect(clamp01(4)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("stepIndexForProgress", () => {
  it("répartit trois étapes sur la progression", () => {
    expect(stepIndexForProgress(0)).toBe(0);
    expect(stepIndexForProgress(0.33)).toBe(0);
    expect(stepIndexForProgress(0.34)).toBe(1);
    expect(stepIndexForProgress(0.66)).toBe(1);
    expect(stepIndexForProgress(0.67)).toBe(2);
    expect(stepIndexForProgress(1)).toBe(2);
  });

  it("borne les progressions hors limites", () => {
    expect(stepIndexForProgress(-1)).toBe(0);
    expect(stepIndexForProgress(3)).toBe(2);
    expect(stepIndexForProgress(0.5, 1)).toBe(0);
  });
});

describe("stickyProgress", () => {
  const top = 52;
  const pinned = 848;
  const track = 3000;

  it("vaut 0 avant le collage et 1 en fin de piste", () => {
    expect(stickyProgress(400, track, pinned, top)).toBe(0);
    expect(stickyProgress(52, track, pinned, top)).toBe(0);
    expect(stickyProgress(52 - (track - pinned), track, pinned, top)).toBe(1);
    expect(stickyProgress(-4000, track, pinned, top)).toBe(1);
  });

  it("avance proportionnellement au défilement", () => {
    const half = 52 - (track - pinned) / 2;
    expect(stickyProgress(half, track, pinned, top)).toBeCloseTo(0.5, 5);
  });

  it("renvoie 1 si la piste ne permet pas de collage", () => {
    expect(stickyProgress(0, 600, 848, top)).toBe(1);
  });
});

describe("elementProgress et damp", () => {
  it("mesure la traversée d'un élément dans la fenêtre", () => {
    expect(elementProgress(900, 600, 900)).toBe(0);
    expect(elementProgress(150, 600, 900)).toBeCloseTo(0.5, 5);
    expect(elementProgress(-600, 600, 900)).toBe(1);
  });

  it("lisse vers la cible sans la dépasser", () => {
    let value = 0;
    for (let index = 0; index < 200; index += 1) value = damp(value, 1, 6, 1 / 60);
    expect(value).toBeGreaterThan(0.999);
    expect(value).toBeLessThanOrEqual(1);
    expect(damp(0, 1, 6, 0)).toBe(0);
    expect(damp(0, 1, 6, 10)).toBe(1);
  });
});
