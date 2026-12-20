import { describe, expect, it } from "vitest";
import { recognitionErrorMessage } from "./voice";

describe("recognitionErrorMessage", () => {
  it("explique le refus du micro", () => {
    expect(recognitionErrorMessage("not-allowed")).toContain("Micro refusé");
    expect(recognitionErrorMessage("service-not-allowed")).toContain("Micro refusé");
  });

  it("explique l'absence de parole et de micro", () => {
    expect(recognitionErrorMessage("no-speech")).toContain("Aucune parole");
    expect(recognitionErrorMessage("audio-capture")).toContain("Aucun microphone");
  });

  it("retombe sur un message générique", () => {
    expect(recognitionErrorMessage(undefined)).toContain("Reconnaissance vocale impossible");
  });
});
