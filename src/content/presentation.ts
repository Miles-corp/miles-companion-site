/**
 * Contenu éditorial et réglages de la page de présentation.
 *
 * Le concours est volontairement centralisé ici : le lot, les dates et les
 * règles se modifient à un seul endroit. Les mêmes informations sont visibles
 * dans la section « Concours » et dans le JSON-LD de index.html (FAQ).
 */
export const SITE_URL = "https://miles-companion.netlify.app";
export const PUBLIC_REPO = "https://github.com/Miles-corp/miles-companion-site";

export const PAGE_TITLE = "Miles Box — l'assistant IA local qui reste chez vous";
export const PAGE_DESCRIPTION =
  "Miles Box, le prototype d'assistant IA local de Miles Companion : mémoire sur la box, capteurs réels, actions confirmées. Photos réelles, sans cloud.";
export const OG_IMAGE = `${SITE_URL}/assets/img/og-miles-box.jpg`;

export const NAV_ITEMS = [
  { href: "#prototype", label: "Le prototype" },
  { href: "#cockpit", label: "Le cockpit" },
  { href: "#local", label: "Local d'abord" },
  { href: "#faq", label: "Questions" },
  { href: "#concours", label: "Concours" },
];

export const CONTEST = {
  enabled: true,
  name: "Concours de lancement Miles Box",
  prize: "un boîtier prototype Miles Box",
  startLabel: "16 décembre 2026",
  endLabel: "31 janvier 2027 à 23 h 59",
  endIso: "2027-01-31T22:59:59.000Z",
  drawLabel: "3 février 2027",
  timezone: "heure de Paris",
  rules: [
    "Concours gratuit, sans obligation d'achat, organisé par Milescorp.",
    "Ouvert du 16 décembre 2026 au 31 janvier 2027 à 23 h 59 (heure de Paris), en France métropolitaine.",
    "Une participation par personne, avec une adresse e-mail valide.",
    "Lot : un boîtier prototype Miles Box imprimé en 3D, non commercialisé.",
    "Tirage au sort le 3 février 2027 parmi les personnes inscrites.",
    "Partager le site aide à le faire connaître, mais n'est pas obligatoire pour participer et ne change pas les chances au tirage.",
    "Nom et e-mail servent uniquement à contacter la personne gagnante. Ils sont supprimés après le tirage, sur simple demande via le formulaire de contact.",
  ],
};

export const FAQ_ITEMS = [
  {
    q: "Miles Box, c'est quoi ?",
    a: "Miles Box est un boîtier compact imaginé par Milescorp pour faire tourner MILES, un assistant personnel, et le piloter avec Miles Companion. Le cockpit lit les capteurs de la machine, garde missions, routines et souvenirs en local, et demande votre accord avant toute action sensible.",
  },
  {
    q: "Est-ce un produit fini ?",
    a: "Non. Les photos montrent un prototype bleu imprimé en 3D, avec ses traces d'impression et ses pièces encore à l'essai. Le boîtier, les finitions et l'électronique évoluent encore. Miles Box n'est pas en vente aujourd'hui.",
  },
  {
    q: "Mes données partent-elles dans le cloud ?",
    a: "Le cockpit, la mémoire, les missions et les journaux restent sur la box. Le site de présentation que vous lisez est hébergé sur Netlify, mais la box n'envoie rien vers lui. Pour le modèle IA, vous choisissez sur la box un fournisseur local ou un service distant : rien n'est imposé.",
  },
  {
    q: "Comment les actions sensibles sont-elles protégées ?",
    a: "Une action sensible ne démarre qu'après votre confirmation. Le jeton de confirmation est à usage unique et expire au bout de 60 secondes. Les comptes sont créés sur la box, avec deux administrateurs maximum, et l'interface n'affiche jamais vos clés d'accès.",
  },
  {
    q: "Le concours de lancement est-il payant ?",
    a: "Non. Le concours est gratuit et sans obligation d'achat. Il se termine le 31 janvier 2027 à 23 h 59 (heure de Paris) et le tirage au sort a lieu le 3 février 2027. Une participation par personne, ouverte en France métropolitaine. Le lot est un boîtier prototype Miles Box.",
  },
  {
    q: "Puis-je acheter une Miles Box ?",
    a: "Pas pour le moment. Vous pouvez suivre le projet en laissant votre e-mail dans le formulaire de contact, nous écrire pour proposer votre aide, ou participer au concours de lancement.",
  },
];
