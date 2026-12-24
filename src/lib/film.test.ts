import { describe, expect, it } from "vitest";
import { FILM_STEPS, clamp01, filmPose, mix, smoothStep } from "./film";

describe("filmPose", () => {
  it("commence et finit sur le cadrage héros, boîtier fermé", () => {
    const start = filmPose(0);
    const end = filmPose(1);
    expect(start.azimuth).toBeCloseTo(0.52, 5);
    expect(start.elevation).toBeCloseTo(0.34, 5);
    expect(start.distance).toBeCloseTo(end.distance, 5);
    expect(start.distance).toBeGreaterThan(0.8);
    expect(start.distance).toBeLessThan(1);
    expect(start.lidLift).toBe(0);
    expect(start.lidOffsetX).toBe(0);
    expect(start.lidTilt).toBe(0);
    expect(end.azimuth).toBeCloseTo(0.52, 5);
    expect(end.elevation).toBeCloseTo(0.34, 5);
    expect(end.lidLift).toBe(0);
    expect(end.yaw).toBeCloseTo(Math.PI * 2, 5);
  });

  it("ouvre le couvercle et le déporte au milieu du film", () => {
    const open = filmPose(0.48);
    const exploded = filmPose(0.75);
    expect(open.lidLift).toBeGreaterThan(0.8);
    expect(open.lidOffsetX).toBeGreaterThan(0);
    expect(open.lidTilt).toBeGreaterThan(0.15);
    expect(exploded.lidLift).toBeGreaterThan(open.lidLift);
    expect(exploded.lidOffsetX).toBeGreaterThan(0.4);
    expect(exploded.lidTilt).toBeGreaterThan(0.35);
    expect(exploded.step).toBe(2);
  });

  it("progresse par étapes de légende cohérentes", () => {
    expect(filmPose(0).step).toBe(0);
    expect(filmPose(0.29).step).toBe(0);
    expect(filmPose(0.3).step).toBe(1);
    expect(filmPose(0.59).step).toBe(1);
    expect(filmPose(0.6).step).toBe(2);
    expect(filmPose(1).step).toBe(2);
    expect(FILM_STEPS).toBe(3);
  });

  it("borne les valeurs et reste continu", () => {
    expect(clamp01(-2)).toBe(0);
    expect(clamp01(3)).toBe(1);
    expect(smoothStep(0, 1, 0.5)).toBeCloseTo(0.5, 6);
    expect(mix(2, 10, 0.25)).toBe(4);
    let previous = filmPose(0);
    for (let i = 1; i <= 100; i += 1) {
      const pose = filmPose(i / 100);
      expect(Math.abs(pose.lidLift - previous.lidLift)).toBeLessThan(0.3);
      expect(Math.abs(pose.azimuth - previous.azimuth)).toBeLessThan(0.2);
      previous = pose;
    }
  });
});
