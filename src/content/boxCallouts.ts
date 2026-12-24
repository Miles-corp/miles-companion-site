/**
 * Légendes façon schéma SVT du chapitre « La Miles Box » : chaque légende
 * pointe un élément réel du boîtier par un trait fin. Les points d'ancrage
 * sont projetés depuis la scène 3D (BoxStage) ; les positions par défaut
 * servent de repli lisible quand la 3D est indisponible.
 */
export type BoxAnchorId = "monogram" | "lid" | "openings" | "shell" | "interior" | "body";

export interface BoxCallout {
  id: string;
  anchor: BoxAnchorId;
  /** Étapes du film (0 fermé, 1 couvercle, 2 éclaté) où la légende apparaît. */
  steps: number[];
  index: string;
  title: string;
  detail: string;
  side: "left" | "right";
  /** Position du bord du libellé dans le cadre (0..1) : colonne gauche/droite. */
  labelX: number;
  labelY: number;
  /** Position de repli du point d'ancrage dans la scène (0..1). */
  fallbackX: number;
  fallbackY: number;
}

export const BOX_CALLOUTS: BoxCallout[] = [
  {
    id: "body",
    anchor: "body",
    steps: [0],
    index: "01",
    title: "Boîtier imprimé en 3D",
    detail: "Coque bleue, conception originale",
    side: "left",
    labelX: 0.25,
    labelY: 0.58,
    fallbackX: 0.4,
    fallbackY: 0.62,
  },
  {
    id: "monogram",
    anchor: "monogram",
    steps: [0],
    index: "02",
    title: "Monogramme MILES",
    detail: "En relief sur le couvercle",
    side: "right",
    labelX: 0.75,
    labelY: 0.34,
    fallbackX: 0.52,
    fallbackY: 0.34,
  },
  {
    id: "lid",
    anchor: "lid",
    steps: [0, 1, 2],
    index: "03",
    title: "Couvercle",
    detail: "Se soulève pour révéler l'intérieur",
    side: "left",
    labelX: 0.25,
    labelY: 0.34,
    fallbackX: 0.66,
    fallbackY: 0.3,
  },
  {
    id: "openings",
    anchor: "openings",
    steps: [1],
    index: "04",
    title: "Ouvertures du couvercle",
    detail: "Fentes et passages imprimés",
    side: "right",
    labelX: 0.75,
    labelY: 0.48,
    fallbackX: 0.58,
    fallbackY: 0.44,
  },
  {
    id: "shell",
    anchor: "shell",
    steps: [1, 2],
    index: "05",
    title: "Coque",
    detail: "Base imprimée qui reçoit l'électronique",
    side: "left",
    labelX: 0.25,
    labelY: 0.78,
    fallbackX: 0.36,
    fallbackY: 0.68,
  },
  {
    id: "interior",
    anchor: "interior",
    steps: [2],
    index: "06",
    title: "Compartiment",
    detail: "Accueille le PC et l'ESP32",
    side: "right",
    labelX: 0.75,
    labelY: 0.7,
    fallbackX: 0.5,
    fallbackY: 0.62,
  },
];

/** Légendes visibles pour une étape donnée (toutes si `step` est nul). */
export function calloutsForStep(step: number | null): BoxCallout[] {
  if (step === null) return BOX_CALLOUTS;
  return BOX_CALLOUTS.filter((callout) => callout.steps.includes(step));
}
