import { describe, expect, it } from "vitest";
import {
  clamp01,
  createParticles,
  particleCountForWidth,
  ribbonPoints,
  scrollProgress,
  seededRandom,
} from "./cinematic";

describe("cinematic", () => {
  it("produit un PRNG déterministe", () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect(a()).toBe(b());
    expect(a()).toBe(b());
  });

  it("génère des particules stables et bornées", () => {
    const particles = createParticles(60, 7);
    expect(particles).toHaveLength(60);
    expect(createParticles(60, 7)).toEqual(particles);
    for (const particle of particles) {
      expect(particle.x).toBeGreaterThanOrEqual(0);
      expect(particle.x).toBeLessThanOrEqual(1);
      expect(particle.depth).toBeGreaterThan(0);
      expect([0, 1, 2]).toContain(particle.tone);
    }
  });

  it("adapte le nombre de particules à la largeur", () => {
    expect(particleCountForWidth(390)).toBeLessThan(particleCountForWidth(1440));
    expect(particleCountForWidth(0)).toBe(40);
  });

  it("trace un ruban continu", () => {
    const points = ribbonPoints(1000, 800, 0.4, 90, 20);
    expect(points).toHaveLength(21);
    expect(points[0].x).toBeLessThan(points[points.length - 1].x);
    expect(points.every((p) => Number.isFinite(p.y))).toBe(true);
  });

  it("borne la progression de défilement", () => {
    expect(scrollProgress(-10, 2000, 1000)).toBe(0);
    expect(scrollProgress(500, 2000, 1000)).toBeCloseTo(0.5);
    expect(scrollProgress(5000, 2000, 1000)).toBe(1);
    expect(scrollProgress(10, 500, 1000)).toBe(0);
    expect(clamp01(Number.NaN)).toBe(0);
  });
});
