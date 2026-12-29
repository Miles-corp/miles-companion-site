import { describe, expect, it } from "vitest";
import {
  IDEA_STATUSES,
  IDEA_STATUS_VALUES,
  ideaAuthorLabel,
  ideaDateLabel,
  ideaResponseLabel,
  ideaStatusClass,
  ideaStatusLabel,
  ideaSupportLabel,
  ideasFilterValue,
  isIdeaStatus,
  validateIdeaDraft,
} from "./ideas";

describe("statuts des idées", () => {
  it("expose les cinq statuts validés avec des libellés et classes distincts", () => {
    expect(IDEA_STATUS_VALUES).toEqual([
      "a_letude",
      "retenue",
      "en_developpement",
      "integree",
      "non_retenue",
    ]);
    expect(IDEA_STATUSES.map((status) => status.label)).toEqual([
      "À l’étude",
      "Retenue",
      "En développement",
      "Intégrée",
      "Non retenue",
    ]);
    expect(new Set(IDEA_STATUSES.map((status) => status.className)).size).toBe(5);
    expect(ideaStatusLabel("en_developpement")).toBe("En développement");
    expect(ideaStatusClass("inconnu")).toBe("st-etude");
    expect(isIdeaStatus("integree")).toBe(true);
    expect(isIdeaStatus("publiee")).toBe(false);
    expect(ideasFilterValue("")).toBe("");
    expect(ideasFilterValue("nope" as never)).toBe("");
  });
});

describe("validation d'une proposition", () => {
  it("accepte un titre 5–120, un texte 20–2 000 et un pseudo vide", () => {
    const result = validateIdeaDraft({
      title: "  Un mode mémoire partagée  ",
      body: "Décrire l'usage, le problème résolu et ce qui serait utile au quotidien.",
      pseudo: "",
    });
    expect(result.ok).toBe(true);
    expect(result.value.title).toBe("Un mode mémoire partagée");
    expect(result.value.pseudo).toBeNull();
  });

  it("refuse les champs trop courts, trop longs ou le pseudo invalide", () => {
    expect(
      validateIdeaDraft({ title: "abc", body: "x".repeat(20) }).errors.title,
    ).toBeTruthy();
    expect(
      validateIdeaDraft({ title: "x".repeat(121), body: "x".repeat(20) }).errors.title,
    ).toBeTruthy();
    expect(validateIdeaDraft({ title: "Titre ok", body: "trop court" }).errors.body).toBeTruthy();
    expect(
      validateIdeaDraft({ title: "Titre ok", body: "x".repeat(2001) }).errors.body,
    ).toBeTruthy();
    const badPseudo = validateIdeaDraft({
      title: "Titre ok",
      body: "x".repeat(20),
      pseudo: "moi@exemple.fr",
    });
    expect(badPseudo.ok).toBe(false);
    expect(badPseudo.errors.pseudo).toBeTruthy();
  });
});

describe("affichage public d'une idée", () => {
  it("n'affiche jamais d'e-mail : pseudo valide ou mention neutre", () => {
    expect(ideaAuthorLabel({ pseudo: "Camille" })).toBe("Camille");
    expect(ideaAuthorLabel({ pseudo: null })).toBe("Visiteur vérifié");
    expect(ideaAuthorLabel({ pseudo: "   " })).toBe("Visiteur vérifié");
    expect(ideaAuthorLabel({ pseudo: "moi@exemple.fr" })).toBe("Visiteur vérifié");
  });

  it("formate les libellés de soutien et de date", () => {
    expect(ideaSupportLabel(0, false)).toBe("Soutenir (0 soutien)");
    expect(ideaSupportLabel(1, true)).toBe("Retirer mon soutien (1 soutien)");
    expect(ideaSupportLabel(3, false)).toBe("Soutenir (3 soutiens)");
    expect(ideaDateLabel({ publishedAt: null, createdAt: Date.UTC(2027, 0, 12, 12) })).toBe(
      "12 janvier 2027",
    );
    expect(
      ideaDateLabel({
        publishedAt: Date.UTC(2027, 1, 2, 12),
        createdAt: Date.UTC(2027, 0, 12, 12),
      }),
    ).toBe("2 février 2027");
  });

  it("ne renvoie une réponse officielle que si elle est non vide", () => {
    expect(ideaResponseLabel({ officialResponse: null })).toBeNull();
    expect(ideaResponseLabel({ officialResponse: { text: "   ", at: null } })).toBeNull();
    expect(ideaResponseLabel({ officialResponse: { text: " Merci ! ", at: null } })).toBe(
      "Merci !",
    );
  });
});
