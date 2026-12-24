import { describe, expect, it } from "vitest";
import { describeUpdateChanges } from "./notifications";

describe("describeUpdateChanges", () => {
  it("signale une version disponible une seule fois", () => {
    const first = describeUpdateChanges(
      null,
      { installed: "1.2.0", available: "1.2.1" },
      "Système MILES",
      "system",
    );
    expect(first.messages).toHaveLength(1);
    expect(first.messages[0].title).toContain("disponible");
    const second = describeUpdateChanges(
      first.snapshot,
      { installed: "1.2.0", available: "1.2.1" },
      "Système MILES",
      "system",
    );
    expect(second.messages).toHaveLength(0);
  });

  it("signale une installation terminée", () => {
    const result = describeUpdateChanges(
      { installed: "1.2.0", available: null },
      { installed: "1.2.1", available: null },
      "MILES",
      "app",
    );
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].title).toContain("installée");
    expect(result.messages[0].body).toContain("1.2.1");
  });

  it("signale un redémarrage en attente", () => {
    const result = describeUpdateChanges(
      { installed: "1.2.0", pending: null },
      { installed: "1.2.0", pending: "1.2.1" },
      "Système MILES",
      "system",
    );
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].title).toContain("redémarrage");
  });
});
