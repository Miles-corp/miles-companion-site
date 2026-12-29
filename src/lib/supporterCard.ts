/**
 * Helpers de la carte de soutien MILES (testables, sans DOM) :
 * formatage de date, libellés, validation du pseudo facultatif et variante
 * graphique déterministe dérivée du numéro permanent de la carte.
 *
 * La carte est neutre : elle n'affiche jamais le choix d'avis (J'aime ou
 * J'aime pas), ni aucune adresse e-mail.
 */
import type { SupporterCardData } from "./publicApi";

export const CARD_BLUE = "#5aa7ff";
export const CARD_VIOLET = "#a78bfa";
export const CARD_BLUE_RGB: readonly [number, number, number] = [90, 167, 255];
export const CARD_VIOLET_RGB: readonly [number, number, number] = [167, 139, 250];

/** Titre de repli quand aucun pseudo n'est renseigné. */
export const CARD_FALLBACK_TITLE = "Soutien MILES";
export const CARD_DESCRIPTION =
  "Merci d’avoir pris part à l’aventure MILES. Votre regard accompagne un assistant personnel local, utile et maîtrisé par son utilisateur.";
export const CARD_KICKER = "Votre voix dans le projet";
export const CARD_CHIP = "Soutien vérifié";
export const CARD_SIGNATURE = "MILES · Carte personnelle";

export const PSEUDO_MIN = 2;
export const PSEUDO_MAX = 24;

const CARD_NUMBER_PATTERN = /^M-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
// Lettres (toutes langues), chiffres, espaces, point, apostrophe, tiret, tiret bas.
// Aucun « @ », chevron ou deux-points : impossible d'y glisser un e-mail ou un lien.
const PSEUDO_PATTERN = /^[\p{L}\p{N}\p{M} .'’_-]+$/u;

export function isValidCardNumber(value: string): boolean {
  return CARD_NUMBER_PATTERN.test(value.trim().toUpperCase());
}

function normalizeCardNumber(value: string | null | undefined): string {
  return String(value ?? "").trim().toUpperCase();
}

/** Nettoie un pseudo saisi : retire les caractères de contrôle et normalise les espaces. */
export function sanitizePseudo(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const cleaned = input
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export type PseudoValidation =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

/** Valide le pseudo facultatif : vide accepté (= null), sinon 2 à 24 caractères imprimables. */
export function validatePseudo(raw: string | null | undefined): PseudoValidation {
  const cleaned = sanitizePseudo(raw);
  if (cleaned === null) return { ok: true, value: null };
  if (cleaned.length < PSEUDO_MIN || cleaned.length > PSEUDO_MAX) {
    return {
      ok: false,
      error: `Le pseudo doit contenir entre ${PSEUDO_MIN} et ${PSEUDO_MAX} caractères (ou rester vide).`,
    };
  }
  if (!PSEUDO_PATTERN.test(cleaned)) {
    return {
      ok: false,
      error:
        "Le pseudo ne peut contenir que des lettres, des chiffres, des espaces, des points, tirets ou apostrophes.",
    };
  }
  return { ok: true, value: cleaned };
}

/** Pseudo affichable sur la carte, ou null si absent / invalide (repli « Soutien MILES »). */
export function displayPseudo(input: string | null | undefined): string | null {
  const result = validatePseudo(input);
  return result.ok ? result.value : null;
}

const FR_DATE_FORMATTER =
  typeof Intl !== "undefined"
    ? new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Europe/Paris",
      })
    : null;

const FR_MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
] as const;

function toDate(value: number | string | Date | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Date longue en français, ex. « 12 janvier 2027 ». Chaîne vide si la date est invalide. */
export function formatFrenchDate(value: number | string | Date | null | undefined): string {
  const date = toDate(value);
  if (!date) return "";
  if (FR_DATE_FORMATTER) {
    try {
      return FR_DATE_FORMATTER.format(date);
    } catch {
      /* repli ci-dessous */
    }
  }
  // Repli sans Intl (date locale du navigateur).
  return `${date.getDate()} ${FR_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function cardDateLabel(confirmedAt: number | string | Date | null | undefined): string {
  const date = formatFrenchDate(confirmedAt);
  return date ? `Confirmé le ${date}` : "Date de confirmation non renseignée";
}

export function cardSerialLabel(number: string): string {
  const clean = normalizeCardNumber(number);
  return clean ? `Carte de soutien · N° ${clean}` : "Carte de soutien";
}

export function cardNumberTag(number: string): string {
  const clean = normalizeCardNumber(number);
  return clean ? `Carte n° ${clean}` : "Carte de soutien";
}

export function cardFilename(number: string): string {
  const clean = normalizeCardNumber(number).replace(/[^A-Z0-9-]/g, "");
  return clean ? `miles-carte-${clean}.png` : "miles-carte-soutenir.png";
}

/* ---------- Variantes graphiques déterministes ---------- */

export interface CardVariant {
  index: 0 | 1 | 2;
  id: "A" | "B" | "C";
  name: string;
  /** Angle du dégradé de fond, en degrés. */
  angle: number;
  /** Proportion de bleu dans le mélange (pourcentage). */
  blueMix: number;
  /** Position du halo bleu/violet (pourcentage de la carte). */
  haloX: number;
  haloY: number;
  /** Couleur combinée (bleu + violet) utilisée pour le halo et la bordure. */
  accent: string;
  accentRgb: readonly [number, number, number];
}

export const CARD_VARIANTS: readonly CardVariant[] = [
  {
    index: 0,
    id: "A",
    name: "équilibrée",
    angle: 128,
    blueMix: 50,
    haloX: 28,
    haloY: 18,
    accent: "#80a0fa",
    accentRgb: [128, 160, 250],
  },
  {
    index: 1,
    id: "B",
    name: "bleu → violet",
    angle: 105,
    blueMix: 62,
    haloX: 22,
    haloY: 14,
    accent: "#6ea2fc",
    accentRgb: [110, 162, 252],
  },
  {
    index: 2,
    id: "C",
    name: "violet → bleu",
    angle: 152,
    blueMix: 38,
    haloX: 34,
    haloY: 22,
    accent: "#9294fc",
    accentRgb: [146, 148, 252],
  },
] as const;

/** Hash FNV-1a 32 bits, stable et déterministe. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Variante graphique (A, B ou C) dérivée uniquement du numéro de carte. */
export function cardVariant(number: string): CardVariant {
  const clean = normalizeCardNumber(number) || CARD_FALLBACK_TITLE;
  return CARD_VARIANTS[hashString(clean) % CARD_VARIANTS.length];
}

/* ---------- Modèle d'affichage (jamais d'e-mail) ---------- */

export interface SupporterCardView {
  number: string;
  serialLabel: string;
  numberTag: string;
  chip: string;
  kicker: string;
  title: string;
  description: string;
  dateLabel: string;
  tags: readonly [string, string];
  signature: string;
  pseudo: string | null;
  filename: string;
  ariaLabel: string;
  variant: CardVariant;
}

/**
 * Construit le modèle public de la carte à partir de la réponse API.
 * Seuls number / pseudo / confirmedAt sont lus : toute propriété
 * supplémentaire (e-mail éventuel) est ignorée et n'entre jamais dans le rendu.
 */
export function buildSupporterCardView(
  card: Pick<SupporterCardData, "number" | "pseudo" | "confirmedAt">,
): SupporterCardView {
  const number = normalizeCardNumber(card.number);
  const pseudo = displayPseudo(card.pseudo);
  const title = pseudo ?? CARD_FALLBACK_TITLE;
  const dateLabel = cardDateLabel(card.confirmedAt);
  const serialLabel = cardSerialLabel(number);
  const numberTag = cardNumberTag(number);
  const variant = cardVariant(number);
  const ariaLabel = number
    ? `Carte de soutien MILES n° ${number}, ${title}, ${dateLabel}.`
    : `Carte de soutien MILES, ${title}, ${dateLabel}.`;
  return {
    number,
    serialLabel,
    numberTag,
    chip: CARD_CHIP,
    kicker: CARD_KICKER,
    title,
    description: CARD_DESCRIPTION,
    dateLabel,
    tags: ["Avis vérifié", numberTag],
    signature: CARD_SIGNATURE,
    pseudo,
    filename: cardFilename(number),
    ariaLabel,
    variant,
  };
}
