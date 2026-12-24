import { describe, expect, it } from "vitest";
import { BOX_CALLOUTS, calloutsForStep } from "./boxCallouts";
import { FOUNDERS, founderById } from "./founders";

describe("légendes de la Miles Box", () => {
  it("décrit les éléments du boîtier avec des identifiants uniques", () => {
    const ids = BOX_CALLOUTS.map((callout) => callout.id);
    expect(new Set(ids).size).toBe(ids.length);
    const anchors = new Set(BOX_CALLOUTS.map((callout) => callout.anchor));
    expect(anchors).toEqual(
      new Set(["body", "monogram", "lid", "openings", "shell", "interior"]),
    );
  });

  it("répartit les légendes sur les trois étapes du film", () => {
    expect(calloutsForStep(0).map((c) => c.id)).toEqual(["body", "monogram", "lid"]);
    expect(calloutsForStep(1).map((c) => c.id)).toEqual(["lid", "openings", "shell"]);
    expect(calloutsForStep(2).map((c) => c.id)).toEqual(["lid", "shell", "interior"]);
    for (const step of [0, 1, 2]) {
      expect(calloutsForStep(step).length).toBeLessThanOrEqual(3);
    }
    expect(calloutsForStep(null)).toHaveLength(BOX_CALLOUTS.length);
  });

  it("garde les libellés dans les colonnes gauche et droite", () => {
    for (const callout of BOX_CALLOUTS) {
      expect(callout.labelX).toBeGreaterThanOrEqual(0);
      expect(callout.labelX).toBeLessThanOrEqual(1);
      expect(callout.labelY).toBeGreaterThanOrEqual(0);
      expect(callout.labelY).toBeLessThanOrEqual(1);
      if (callout.side === "left") expect(callout.labelX).toBeLessThan(0.5);
      else expect(callout.labelX).toBeGreaterThan(0.5);
      expect(callout.fallbackX).toBeGreaterThanOrEqual(0);
      expect(callout.fallbackY).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("cartes créateurs", () => {
  it("contient Stan et Adam avec des accents distincts", () => {
    expect(FOUNDERS.map((founder) => founder.name)).toEqual(["Stan", "Adam"]);
    expect(new Set(FOUNDERS.map((founder) => founder.accent)).size).toBe(2);
    expect(founderById("stan").role).toBe("Intelligence & site web");
    expect(founderById("adam").role).toBe("Conception & construction");
  });

  it("ne contient aucune donnée personnelle ajoutée", () => {
    for (const founder of FOUNDERS) {
      expect(founder.name.length).toBeLessThanOrEqual(4);
      expect(founder.tags.length).toBeGreaterThan(0);
      expect(founder.roleDescription).toBeTruthy();
    }
  });
});
