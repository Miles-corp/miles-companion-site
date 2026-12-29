import { describe, expect, it } from "vitest";
import {
  buildSupporterCardView,
  cardDateLabel,
  cardFilename,
  cardNumberTag,
  cardSerialLabel,
  cardVariant,
  CARD_BLUE,
  CARD_VARIANTS,
  CARD_VIOLET,
  formatFrenchDate,
  hashString,
  isValidCardNumber,
  sanitizePseudo,
  validatePseudo,
} from "./supporterCard";

describe("format de date français", () => {
  it("formate une date longue en français (heure de Paris)", () => {
    expect(formatFrenchDate(Date.UTC(2027, 0, 12, 12))).toBe("12 janvier 2027");
    expect(formatFrenchDate("2027-02-01T10:00:00Z")).toBe("1 février 2027");
    expect(cardDateLabel(Date.UTC(2027, 0, 12, 12))).toBe("Confirmé le 12 janvier 2027");
  });

  it("gère une date absente ou invalide sans rien inventer", () => {
    expect(formatFrenchDate(null)).toBe("");
    expect(formatFrenchDate("pas une date")).toBe("");
    expect(cardDateLabel(Number.NaN)).toContain("non renseignée");
  });
});

describe("variante graphique déterministe", () => {
  it("donne toujours la même variante pour un même numéro", () => {
    const first = cardVariant("M-7K4P-92QX");
    const second = cardVariant("m-7k4p-92qx");
    expect(first).toEqual(second);
    expect(CARD_VARIANTS).toContain(first);
    expect(hashString("MILES")).toBe(hashString("MILES"));
    expect(hashString("MILES")).not.toBe(hashString("MILES2"));
  });

  it("varie selon le numéro tout en restant dans la palette bleu + violet", () => {
    const numbers = [
      "M-AAAA-2222",
      "M-BBBB-3333",
      "M-CCCC-4444",
      "M-DDDD-5555",
      "M-EEEE-6666",
      "M-FFFF-7777",
      "M-GGGG-8888",
      "M-HHHH-9999",
    ];
    const ids = new Set(numbers.map((number) => cardVariant(number).id));
    expect(ids.size).toBeGreaterThan(1);
    for (const number of numbers) {
      const variant = cardVariant(number);
      expect(variant.angle).toBeGreaterThan(0);
      expect(variant.blueMix).toBeGreaterThanOrEqual(35);
      expect(variant.blueMix).toBeLessThanOrEqual(65);
      expect(variant.accentRgb).toHaveLength(3);
    }
    expect(CARD_BLUE).toBe("#5aa7ff");
    expect(CARD_VIOLET).toBe("#a78bfa");
  });

  it("reconnaît le format de numéro M-XXXX-XXXX", () => {
    expect(isValidCardNumber("M-7K4P-92QX")).toBe(true);
    expect(isValidCardNumber("m-7k4p-92qx")).toBe(true);
    expect(isValidCardNumber("M-123")).toBe(false);
    expect(isValidCardNumber("7K4P92QX")).toBe(false);
  });
});

describe("pseudo facultatif", () => {
  it("accepte un pseudo vide (= null)", () => {
    expect(validatePseudo("")).toEqual({ ok: true, value: null });
    expect(validatePseudo("   ")).toEqual({ ok: true, value: null });
    expect(validatePseudo(null)).toEqual({ ok: true, value: null });
    expect(validatePseudo(undefined)).toEqual({ ok: true, value: null });
    expect(sanitizePseudo("  Camille  ")).toBe("Camille");
  });

  it("accepte 2 à 24 caractères imprimables", () => {
    expect(validatePseudo(" Camille ")).toEqual({ ok: true, value: "Camille" });
    expect(validatePseudo("Élodie-Marie")).toEqual({ ok: true, value: "Élodie-Marie" });
    expect(validatePseudo("x".repeat(24)).ok).toBe(true);
  });

  it("refuse trop court, trop long, lien ou e-mail déguisé", () => {
    expect(validatePseudo("A").ok).toBe(false);
    expect(validatePseudo("x".repeat(25)).ok).toBe(false);
    expect(validatePseudo("<b>moi</b>").ok).toBe(false);
    expect(validatePseudo("http://exemple.fr").ok).toBe(false);
    expect(validatePseudo("moi@exemple.fr").ok).toBe(false);
  });
});

describe("modèle public de la carte", () => {
  const card = {
    number: "M-7K4P-92QX",
    pseudo: "Camille",
    confirmedAt: Date.UTC(2027, 0, 12, 12),
  };

  it("produit les libellés attendus", () => {
    const view = buildSupporterCardView(card);
    expect(view.serialLabel).toBe("Carte de soutien · N° M-7K4P-92QX");
    expect(view.numberTag).toBe("Carte n° M-7K4P-92QX");
    expect(view.title).toBe("Camille");
    expect(view.dateLabel).toBe("Confirmé le 12 janvier 2027");
    expect(view.tags).toEqual(["Avis vérifié", "Carte n° M-7K4P-92QX"]);
    expect(view.filename).toBe("miles-carte-M-7K4P-92QX.png");
    expect(view.ariaLabel).toContain("M-7K4P-92QX");
    expect(view.signature).toBe("MILES · Carte personnelle");
    // La carte est neutre : elle n'affiche jamais le choix d'avis.
    expect(JSON.stringify(view).toLowerCase()).not.toContain("j'aime");
    expect(JSON.stringify(view).toLowerCase()).not.toContain("vote");
  });

  it("retombe sur « Soutien MILES » sans pseudo valide", () => {
    expect(buildSupporterCardView({ ...card, pseudo: null }).title).toBe("Soutien MILES");
    expect(buildSupporterCardView({ ...card, pseudo: "   " }).title).toBe("Soutien MILES");
    expect(buildSupporterCardView({ ...card, pseudo: "A" }).title).toBe("Soutien MILES");
    expect(buildSupporterCardView({ ...card, pseudo: "moi@exemple.fr" }).title).toBe(
      "Soutien MILES",
    );
  });

  it("n'expose jamais d'adresse e-mail même si un champ supplémentaire est fourni", () => {
    const withExtra = {
      ...card,
      email: "camille@exemple.fr",
      vote: "up",
      pseudo: "Camille",
    } as typeof card;
    const view = buildSupporterCardView(withExtra);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("camille@exemple.fr");
    expect(serialized).not.toContain("@");
    expect(view.filename).not.toContain("@");
    expect(Object.keys(view)).not.toContain("email");
  });

  it("ne fabrique pas de numéro quand il est absent ou invalide", () => {
    expect(cardSerialLabel("")).toBe("Carte de soutien");
    expect(cardNumberTag("")).toBe("Carte de soutien");
    expect(cardFilename("")).toBe("miles-carte-soutenir.png");
    const view = buildSupporterCardView({ ...card, number: "" });
    expect(view.serialLabel).toBe("Carte de soutien");
    expect(view.filename).toBe("miles-carte-soutenir.png");
  });
});
