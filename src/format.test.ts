import { describe, expect, it } from "vitest";
import {
  formatAge,
  formatBytes,
  formatDate,
  formatDuration,
  missionLabel,
} from "./format";

describe("formatAge", () => {
  it("gère l'absence de mesure", () => {
    expect(formatAge(null)).toBe("âge inconnu");
    expect(formatAge(undefined)).toBe("âge inconnu");
  });

  it("choisit l'unité", () => {
    expect(formatAge(30)).toBe("il y a 30 s");
    expect(formatAge(120)).toBe("il y a 2 min");
    expect(formatAge(7200)).toBe("il y a 2 h");
    expect(formatAge(172800)).toBe("il y a 2 j");
  });
});

describe("formatDuration", () => {
  it("gère l'absence de valeur", () => {
    expect(formatDuration(null)).toBe("inconnu");
  });

  it("formate secondes, minutes et heures", () => {
    expect(formatDuration(42)).toBe("42 s");
    expect(formatDuration(90)).toBe("1 min 30 s");
    expect(formatDuration(3660)).toBe("1 h 1 min");
  });
});

describe("formatBytes", () => {
  it("gère l'absence de valeur", () => {
    expect(formatBytes(null)).toBe("inconnu");
  });

  it("formate les unités binaires", () => {
    expect(formatBytes(0)).toBe("0 o");
    expect(formatBytes(1024)).toBe("1.0 Kio");
    expect(formatBytes(1536)).toBe("1.5 Kio");
    expect(formatBytes(1048576)).toBe("1.0 Mio");
  });
});

describe("formatDate", () => {
  it("refuse les valeurs absentes ou invalides", () => {
    expect(formatDate(null)).toBe("inconnu");
    expect(formatDate("")).toBe("inconnu");
    expect(formatDate("pas-une-date")).toBe("inconnu");
  });
});

describe("missionLabel", () => {
  it("traduit les états connus", () => {
    expect(missionLabel("completed")).toBe("terminée");
    expect(missionLabel("running")).toBe("en cours");
  });

  it("retombe sur l'état brut", () => {
    expect(missionLabel("custom")).toBe("custom");
    expect(missionLabel("")).toBe("inconnu");
  });
});
