/**
 * Helpers de la section « Proposer une idée » : statuts, validation des
 * champs, libellés d'auteur et de date. Aucune donnée fictive.
 */
import type { Idea, IdeaStatus } from "./publicApi";
import { formatFrenchDate, sanitizePseudo, validatePseudo } from "./supporterCard";

export const IDEA_TITLE_MIN = 5;
export const IDEA_TITLE_MAX = 120;
export const IDEA_BODY_MIN = 20;
export const IDEA_BODY_MAX = 2000;
export const IDEA_AUTHOR_FALLBACK = "Visiteur vérifié";

export interface IdeaStatusMeta {
  value: IdeaStatus;
  label: string;
  className: string;
  description: string;
}

export const IDEA_STATUSES: readonly IdeaStatusMeta[] = [
  {
    value: "a_letude",
    label: "À l’étude",
    className: "st-etude",
    description: "Proposition reçue et relue, en cours d’examen.",
  },
  {
    value: "retenue",
    label: "Retenue",
    className: "st-retenue",
    description: "L’idée retient notre attention et sera étudiée plus précisément.",
  },
  {
    value: "en_developpement",
    label: "En développement",
    className: "st-dev",
    description: "L’idée est en cours de conception ou de développement.",
  },
  {
    value: "integree",
    label: "Intégrée",
    className: "st-integree",
    description: "L’idée a été intégrée à MILES.",
  },
  {
    value: "non_retenue",
    label: "Non retenue",
    className: "st-non",
    description: "L’idée n’a pas été retenue pour le moment.",
  },
] as const;

export const IDEA_STATUS_VALUES: readonly IdeaStatus[] = IDEA_STATUSES.map(
  (status) => status.value,
);

export function isIdeaStatus(value: unknown): value is IdeaStatus {
  return typeof value === "string" && IDEA_STATUS_VALUES.includes(value as IdeaStatus);
}

export function ideaStatusMeta(status: IdeaStatus | string | null | undefined): IdeaStatusMeta {
  const found = IDEA_STATUSES.find((item) => item.value === status);
  return found ?? IDEA_STATUSES[0];
}

export function ideaStatusLabel(status: IdeaStatus | string | null | undefined): string {
  return ideaStatusMeta(status).label;
}

export function ideaStatusClass(status: IdeaStatus | string | null | undefined): string {
  return ideaStatusMeta(status).className;
}

export interface IdeaDraft {
  title: string;
  body: string;
  pseudo?: string | null;
}

export interface IdeaDraftErrors {
  title?: string;
  body?: string;
  pseudo?: string;
}

/** Valide titre (5–120) et texte (20–2 000) ; le pseudo reste facultatif (2–24). */
export function validateIdeaDraft(draft: IdeaDraft): {
  ok: boolean;
  errors: IdeaDraftErrors;
  value: { title: string; body: string; pseudo: string | null };
} {
  const title = draft.title.replace(/\s+/g, " ").trim();
  const body = draft.body.replace(/\r\n/g, "\n").trim();
  const errors: IdeaDraftErrors = {};

  if (title.length < IDEA_TITLE_MIN) {
    errors.title = `Le titre doit contenir au moins ${IDEA_TITLE_MIN} caractères.`;
  } else if (title.length > IDEA_TITLE_MAX) {
    errors.title = `Le titre ne doit pas dépasser ${IDEA_TITLE_MAX} caractères.`;
  }

  if (body.length < IDEA_BODY_MIN) {
    errors.body = `Le texte doit contenir au moins ${IDEA_BODY_MIN} caractères.`;
  } else if (body.length > IDEA_BODY_MAX) {
    errors.body = `Le texte ne doit pas dépasser ${IDEA_BODY_MAX} caractères.`;
  }

  const pseudoResult = validatePseudo(draft.pseudo);
  if (!pseudoResult.ok) errors.pseudo = pseudoResult.error;

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      title,
      body,
      pseudo: pseudoResult.ok ? pseudoResult.value : sanitizePseudo(draft.pseudo),
    },
  };
}

/** Nom affiché pour l'auteur d'une idée : pseudo s'il existe, sinon mention neutre. */
export function ideaAuthorLabel(idea: Pick<Idea, "pseudo">): string {
  const result = validatePseudo(idea.pseudo);
  return result.ok && result.value ? result.value : IDEA_AUTHOR_FALLBACK;
}

/** Date d'une idée publiée (date de publication, sinon de création). */
export function ideaDateLabel(idea: Pick<Idea, "publishedAt" | "createdAt">): string {
  const date =
    typeof idea.publishedAt === "number" && Number.isFinite(idea.publishedAt)
      ? idea.publishedAt
      : idea.createdAt;
  return formatFrenchDate(date);
}

export function ideaSupportLabel(count: number, supported: boolean): string {
  const total = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  const base = `${total} soutien${total < 2 ? "" : "s"}`;
  return supported ? `Retirer mon soutien (${base})` : `Soutenir (${base})`;
}

export function ideaResponseLabel(idea: Pick<Idea, "officialResponse">): string | null {
  const response = idea.officialResponse;
  if (!response || typeof response.text !== "string" || !response.text.trim()) return null;
  return response.text.trim();
}

/** Identifiant de statut valide pour l'API (chaîne vide = toutes). */
export function ideasFilterValue(status: IdeaStatus | "" | null | undefined): IdeaStatus | "" {
  return isIdeaStatus(status) ? status : "";
}
