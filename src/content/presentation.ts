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

export const PAGE_TITLE = "Miles Box — l'assistant IA local qui reste sur votre bureau";
export const PAGE_DESCRIPTION =
  "Miles Box, prototype d'assistant IA local imaginé par deux développeurs : mémoire chez vous, actions validées. En lice au Concours Innovez de Science & Vie Junior.";

export const OG_IMAGE = `${SITE_URL}/assets/img/og-miles-box.jpg`;
/** Image de partage pour une origine donnée (production ou préversion). */
export function ogImageFor(siteUrl: string = SITE_URL): string {
  return `${siteUrl}/assets/img/og-miles-box.jpg`;
}
export const OG_IMAGE_ALT =
  "Le prototype bleu Miles Box, un boîtier imprimé en 3D avec son monogramme MILES, photographié sur un bureau.";

export const NAV_ITEMS = [
  { href: "#film", label: "Le film" },
  { href: "#prototype", label: "Le prototype" },
  { href: "#essentiel", label: "L'essentiel" },
  { href: "#limites", label: "Les limites" },
  { href: "#faq", label: "Questions" },
];

/** Concours d'inventions auquel le projet est inscrit. */
export const COMPETITION = {
  name: "Concours Innovez",
  organizer: "Science & Vie Junior",
  url: "https://science-et-vie-junior.fr/concours-innovez/",
  juryNote: "Le passage devant le jury est prévu en février.",
};

export const FAQ_ITEMS = [
  {
    q: "Miles Box, c'est quoi ?",
    a: "Miles Box est un petit boîtier imaginé par Milescorp pour faire tourner MILES, un assistant personnel, et le piloter avec Miles Companion. Il garde missions, routines et souvenirs en local, et vous demande toujours votre accord avant une action sensible.",
  },
  {
    q: "C'est un produit fini ?",
    a: "Pas encore. Les photos montrent le prototype réel : un boîtier bleu imprimé en 3D, encore perfectible. Les rendus studio montrent la direction qu'on aimerait lui donner. La forme, les finitions et l'électronique vont évoluer. Miles Box n'est pas en vente aujourd'hui.",
  },
  {
    q: "Mes données partent-elles dans le cloud ?",
    a: "Non par défaut. L'écran de contrôle, la mémoire, les missions et les journaux restent sur la box. Pour réfléchir, MILES a besoin d'un modèle d'intelligence artificielle : vous choisissez vous-même, soit un service qui tourne sur la box, soit un service en ligne que vous configurez.",
  },
  {
    q: "Comment sont protégées les actions sensibles ?",
    a: "Une action sensible attend toujours votre feu vert. Cet accord est valable une seule fois et expire au bout de 60 secondes. Deux administrateurs maximum gèrent la box ; les autres comptes restent utilisateurs.",
  },
  {
    q: "Qui est derrière le projet ?",
    a: "Deux développeurs. Miles Box est inscrit au Concours Innovez de Science & Vie Junior ; le passage devant le jury est prévu en février. Vous pouvez nous soutenir en faisant connaître la page ou en nous écrivant.",
  },
  {
    q: "Puis-je acheter une Miles Box ?",
    a: "Pas aujourd'hui : le prototype n'est pas en vente. Vous pouvez suivre l'aventure en nous laissant un message dans le formulaire de contact, en proposant votre aide ou en partageant le projet autour de vous.",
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
  const video = `${SITE_URL}/#film-video`;
  const sections = [
    { id: "film", name: "Le film de Miles Box" },
    { id: "prototype", name: "Le prototype en photos" },
    { id: "essentiel", name: "L'essentiel de Miles Box" },
    { id: "limites", name: "Les limites du projet" },
    { id: "faq", name: "Questions fréquentes" },
    { id: "avis", name: "Votre avis sur Miles Box" },
    { id: "partage", name: "Faire connaître le projet" },
    { id: "soutenir", name: "Soutenir Miles Box au Concours Innovez" },
    { id: "contact", name: "Contacter les deux développeurs" },
  ];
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
        name: "Miles Box",
        alternateName: ["Miles Companion", "Milescorp"],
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
        about: { "@id": product },
        video: { "@id": video },
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: OG_IMAGE,
          width: 1200,
          height: 630,
        },
        image: [
          `${SITE_URL}/assets/img/real-front-960.webp`,
          `${SITE_URL}/assets/img/real-top-960.webp`,
          `${SITE_URL}/assets/img/real-open-960.webp`,
          `${SITE_URL}/assets/img/box-angle-studio-960.webp`,
        ],
        inLanguage: "fr",
        datePublished: "2026-12-16",
        dateModified: "2026-12-17",
        hasPart: sections.map((section) => ({
          "@type": "WebPageElement",
          "@id": `${SITE_URL}/#${section.id}`,
          name: section.name,
          url: `${root}#${section.id}`,
          isPartOf: { "@id": webpage },
        })),
      },
      {
        "@type": "VideoObject",
        "@id": video,
        name: "Miles Box — film de marque",
        description:
          "Film de marque de Miles Box : le monogramme MILES s'allume et traverse un décor de lumière. 14 secondes, avec son.",
        thumbnailUrl: [`${SITE_URL}/assets/img/film-poster-1600.webp`],
        uploadDate: "2026-12-08T00:00:00+01:00",
        duration: "PT14S",
        contentUrl: `${SITE_URL}/assets/miles-film-sound.mp4`,
        inLanguage: "fr",
        isFamilyFriendly: true,
        publisher: { "@id": org },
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
          "Logiciel de Miles Box : il lit les capteurs de la box, garde missions et souvenirs en local, demande votre accord avant une action sensible et laisse choisir le service d'IA.",
        publisher: { "@id": org },
        featureList: [
          "Mesures réelles des capteurs de la box",
          "Mémoire, missions et routines locales",
          "Confirmation explicite des actions sensibles",
          "Choix du service d'IA sur la box",
        ],
      },
      {
        "@type": "Product",
        "@id": product,
        name: "Miles Box",
        description:
          "Boîtier prototype d'assistant IA local imaginé par Milescorp, imprimé en 3D et présenté en photos réelles et en rendus studio. Non commercialisé en décembre 2026.",
        brand: { "@type": "Brand", name: "Miles Box" },
        manufacturer: { "@id": org },
        image: [
          `${SITE_URL}/assets/img/real-front-960.webp`,
          `${SITE_URL}/assets/img/real-top-960.webp`,
          `${SITE_URL}/assets/img/real-open-960.webp`,
          `${SITE_URL}/assets/img/real-angle-960.webp`,
          `${SITE_URL}/assets/img/box-hero-studio-960.webp`,
        ],
        url: root,
      },
      {
        "@type": "FAQPage",
        "@id": faq,
        isPartOf: { "@id": webpage },
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };
}
