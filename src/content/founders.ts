/**
 * Cartes des deux créateurs de MILES (Stan et Adam).
 * Aucune donnée personnelle inventée : seuls les prénoms et les rôles
 * déjà présentés sur la page publique sont utilisés.
 */
export type FounderAccent = "blue" | "violet";

export interface Founder {
  id: "stan" | "adam";
  name: string;
  initial: string;
  accent: FounderAccent;
  cardNumber: string;
  role: string;
  ideaTitle: string;
  ideaDescription: string;
  roleDescription: string;
  tags: string[];
}

export const FOUNDERS: Founder[] = [
  {
    id: "stan",
    name: "Stan",
    initial: "S",
    accent: "blue",
    cardNumber: "01",
    role: "Intelligence & site web",
    ideaTitle: "Un assistant autonome",
    ideaDescription:
      "Pensé pour interagir avec le PC, mémoriser des informations et accomplir des tâches.",
    roleDescription: "Développement de l'assistant et création du site.",
    tags: ["Assistant", "Mémoire", "Site web"],
  },
  {
    id: "adam",
    name: "Adam",
    initial: "A",
    accent: "violet",
    cardNumber: "02",
    role: "Conception & construction",
    ideaTitle: "Un assistant matérialisé",
    ideaDescription: "Pensé comme un véritable boîtier, pour être utilisé au quotidien.",
    roleDescription: "Conception et fabrication physique de la Miles Box.",
    tags: ["Miles Box", "Impression 3D", "Assemblage"],
  },
];

export function founderById(id: Founder["id"]): Founder {
  const founder = FOUNDERS.find((item) => item.id === id);
  if (!founder) throw new Error(`Créateur inconnu : ${id}`);
  return founder;
}
