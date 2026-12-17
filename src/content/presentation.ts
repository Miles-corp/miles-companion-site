/**
 * Contenu éditorial et réglages de la page de présentation.
 *
 * Le concours Innovez est centralisé ici : son nom, son organisateur et son
 * lien officiel se modifient à un seul endroit. Le titre, la description, les
 * balises de partage et le JSON-LD de index.html sont générés depuis ce
 * fichier au build (voir vite.config.ts).
 */
export const SITE_URL = "https://miles-companion.netlify.app";
export const PUBLIC_REPO = "https://github.com/Miles-corp/miles-companion-site";

export const PAGE_TITLE = "Miles Box — l'assistant IA local qui reste chez vous";
export const PAGE_DESCRIPTION =
  "Miles Box, prototype d'assistant IA local : mémoire sur la box, capteurs réels, actions confirmées. Projet de deux développeurs au concours Innovez.";
export const OG_IMAGE = `${SITE_URL}/assets/img/og-miles-box-studio.jpg`;
/** Image de partage pour une origine donnée (production ou préversion). */
export function ogImageFor(siteUrl: string = SITE_URL): string {
  return `${siteUrl}/assets/img/og-miles-box-studio.jpg`;
}
export const OG_IMAGE_ALT =
  "Le prototype bleu de Miles Box, imprimé en 3D, sur fond sombre, avec son monogramme MILES en relief.";

export const NAV_ITEMS = [
  { href: "#prototype", label: "Le prototype" },
  { href: "#cockpit", label: "Le cockpit" },
  { href: "#local", label: "Local d'abord" },
  { href: "#faq", label: "Questions" },
  { href: "#soutenir", label: "Nous soutenir" },
];

/** Concours d'inventions auquel le projet est inscrit. */
export const COMPETITION = {
  name: "Concours Innovez",
  organizer: "Science & Vie Junior",
  url: "https://science-et-vie-junior.fr/concours-innovez/",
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
    a: "Le cockpit, la mémoire, les missions et les journaux restent sur la box. Le site de présentation que vous lisez est hébergé séparément, mais la box n'envoie rien vers lui. Pour le modèle IA, vous choisissez sur la box un fournisseur local ou un service distant : rien n'est imposé.",
  },
  {
    q: "Comment les actions sensibles sont-elles protégées ?",
    a: "Une action sensible ne démarre qu'après votre confirmation. Le jeton de confirmation est à usage unique et expire au bout de 60 secondes. Les comptes sont créés sur la box, avec deux administrateurs maximum, et l'interface n'affiche jamais vos clés d'accès.",
  },
  {
    q: "Qu'est-ce que le Concours Innovez ?",
    a: "C'est un concours d'inventions proposé par Science & Vie Junior. Miles Box y est inscrit, porté par deux développeurs. Le concours ne se déroule pas sur ce site : ici, vous pouvez nous soutenir en partageant la page ou en nous écrivant.",
  },
  {
    q: "Puis-je acheter une Miles Box ?",
    a: "Pas pour le moment. Vous pouvez suivre le projet en nous écrivant via le formulaire de contact, proposer votre aide, ou nous soutenir au Concours Innovez en partageant le site.",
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
        dateModified: "2026-12-17",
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
