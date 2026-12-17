/**
 * Contenu éditorial et réglages de la page de présentation.
 *
 * Le concours est volontairement centralisé ici : le lot, les dates et les
 * règles se modifient à un seul endroit. Le titre, la description, les balises
 * de partage et le JSON-LD de index.html sont générés depuis ce fichier au
 * build (voir vite.config.ts).
 */
export const SITE_URL = "https://miles-companion.netlify.app";
export const PUBLIC_REPO = "https://github.com/Miles-corp/miles-companion-site";

export const PAGE_TITLE = "Miles Box — l'assistant IA local qui reste chez vous";
export const PAGE_DESCRIPTION =
  "Miles Box, le prototype d'assistant IA local de Miles Companion : mémoire sur la box, capteurs réels, actions confirmées. Photos retouchées en studio.";
export const OG_IMAGE = `${SITE_URL}/assets/img/og-miles-box-studio.jpg`;
export const OG_IMAGE_ALT =
  "Le prototype bleu de Miles Box, imprimé en 3D, sur fond sombre, avec son monogramme MILES en relief.";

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
    "Concours gratuit, sans obligation d'achat, organisé par Milescorp, éditeur du site.",
    "Ouvert du 16 décembre 2026 au 31 janvier 2027 à 23 h 59 (heure de Paris), en France métropolitaine.",
    "Une participation par personne, avec une adresse e-mail valide. Les doublons éventuels sont écartés au tirage.",
    "Lot : un boîtier prototype Miles Box imprimé en 3D, non commercialisé.",
    "Tirage au sort le 3 février 2027 parmi les personnes inscrites.",
    "Partager le site aide à le faire connaître, mais n'est pas obligatoire pour participer et ne change pas les chances au tirage.",
    "Nom et e-mail servent uniquement à contacter la personne gagnante. Ils sont supprimés après le tirage, sur simple demande via le formulaire de contact du site. Pour toute question : formulaire de contact du site.",
  ],
};

export const FAQ_ITEMS = [
  {
    q: "Miles Box, c'est quoi ?",
    a: "Miles Box est un boîtier compact imaginé par Milescorp pour faire tourner MILES, un assistant personnel, et le piloter avec Miles Companion. Le cockpit lit les capteurs de la machine, garde missions, routines et souvenirs en local, et demande votre accord avant toute action sensible.",
  },
  {
    q: "Est-ce un produit fini ?",
    a: "Non. Les visuels retouchés en studio montrent un prototype bleu imprimé en 3D, avec ses finitions encore à l'essai. Le boîtier, les finitions et l'électronique évoluent encore. Miles Box n'est pas en vente aujourd'hui.",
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

/** Données structurées schema.org de la page, générées depuis ce contenu. */
export function buildStructuredData() {
  const root = `${SITE_URL}/`;
  const org = `${SITE_URL}/#org`;
  const website = `${SITE_URL}/#website`;
  const webpage = `${SITE_URL}/#webpage`;
  const app = `${SITE_URL}/#app`;
  const product = `${SITE_URL}/#product`;
  const faq = `${SITE_URL}/#faq`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": org,
        name: "Milescorp",
        url: root,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/icons/icon-512.png`,
          width: 512,
          height: 512,
        },
        brand: { "@type": "Brand", name: "Miles Box" },
        sameAs: [PUBLIC_REPO],
      },
      {
        "@type": "WebSite",
        "@id": website,
        url: root,
        name: "Miles Companion",
        alternateName: ["Miles Box", "Milescorp"],
        inLanguage: "fr",
        publisher: { "@id": org },
      },
      {
        "@type": "WebPage",
        "@id": webpage,
        url: root,
        name: PAGE_TITLE,
        description: PAGE_DESCRIPTION,
        isPartOf: { "@id": website },
        about: { "@id": app },
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: OG_IMAGE,
          width: 1200,
          height: 630,
        },
        inLanguage: "fr",
        datePublished: "2026-12-16",
        dateModified: "2026-12-16",
      },
      {
        "@type": "SoftwareApplication",
        "@id": app,
        name: "Miles Companion",
        alternateName: ["Miles Box", "MILES"],
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Debian Linux, Web",
        url: root,
        description:
          "Cockpit local de Miles Box : capteurs réels, missions confirmées, mémoire locale et fournisseur IA choisi explicitement sur la box.",
        publisher: { "@id": org },
        featureList: [
          "Mesures réelles des capteurs de la box",
          "Mémoire, missions et routines locales",
          "Confirmation explicite des actions sensibles",
          "Choix du fournisseur IA sur la box",
        ],
      },
      {
        "@type": "Product",
        "@id": product,
        name: "Miles Box",
        description:
          "Boîtier prototype d'assistant IA local imaginé par Milescorp, imprimé en 3D et présenté en visuels retouchés en studio. Non commercialisé en décembre 2026.",
        brand: { "@type": "Brand", name: "Miles Box" },
        manufacturer: { "@id": org },
        image: [
          `${SITE_URL}/assets/img/box-hero-studio-960.webp`,
          `${SITE_URL}/assets/img/box-top-studio-960.webp`,
          `${SITE_URL}/assets/img/box-open-studio-960.webp`,
        ],
        url: root,
      },
      {
        "@type": "FAQPage",
        "@id": faq,
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };
}
