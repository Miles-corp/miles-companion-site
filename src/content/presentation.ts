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
  "Miles Box, prototype d'assistant IA local imaginé par deux développeurs : mémoire chez vous, actions validées. En lice au Concours Innovez de Science & Vie Junior.";

export const OG_IMAGE = `${SITE_URL}/assets/img/og-miles-box.jpg`;
/** Image de partage pour une origine donnée (production ou préversion). */
export function ogImageFor(siteUrl: string = SITE_URL): string {
  return `${siteUrl}/assets/img/og-miles-box.jpg`;
}
export const OG_IMAGE_ALT =
  "Le boîtier bleu Miles Box et son monogramme MILES en relief, présenté sur fond clair.";

export const NAV_ITEMS = [
  { href: "#film", label: "Le film" },
  { href: "#boite", label: "La boîte" },
  { href: "#essentiel", label: "L'essentiel" },
  { href: "#soutenir", label: "Nous soutenir" },
];

/** Concours d'inventions auquel le projet est inscrit. */
export const COMPETITION = {
  name: "Concours Innovez",
  organizer: "Science & Vie Junior",
  url: "https://science-et-vie-junior.fr/concours-innovez/",
  juryNote: "Le passage devant le jury est prévu en février.",
};

/** Données structurées schema.org de la page, générées depuis ce contenu. */
export function buildStructuredData() {
  const root = `${SITE_URL}/`;
  const org = `${SITE_URL}/#org`;
  const website = `${SITE_URL}/#website`;
  const webpage = `${SITE_URL}/#webpage`;
  const app = `${SITE_URL}/#app`;
  const product = `${SITE_URL}/#product`;
  const video = `${SITE_URL}/#film-video`;
  const sections = [
    { id: "film", name: "Le film de Miles Box" },
    { id: "boite", name: "La boîte sous tous les angles" },
    { id: "essentiel", name: "L'essentiel de Miles Box" },
    { id: "soutenir", name: "Soutenir Miles Box au Concours Innovez" },
    { id: "avis", name: "Votre avis sur Miles Box" },
    { id: "partage", name: "Faire connaître le projet" },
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
          `${SITE_URL}/assets/img/box-hero-light-960.webp`,
          `${SITE_URL}/assets/img/box-detail-light-960.webp`,
          `${SITE_URL}/assets/img/box-inside-light-960.webp`,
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
          "Boîtier prototype d'assistant IA local imaginé par Milescorp, imprimé en 3D. Non commercialisé en décembre 2026.",
        brand: { "@type": "Brand", name: "Miles Box" },
        manufacturer: { "@id": org },
        image: [
          `${SITE_URL}/assets/img/box-hero-light-960.webp`,
          `${SITE_URL}/assets/img/box-detail-light-960.webp`,
          `${SITE_URL}/assets/img/box-inside-light-960.webp`,
        ],
        url: root,
      },
    ],
  };
}
