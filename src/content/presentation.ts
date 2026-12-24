/**
 * Contenu éditorial et réglages des pages publiques (accueil et soutien).
 *
 * Le titre, la description, les balises de partage et le JSON-LD de index.html
 * sont générés depuis ce fichier au build (voir vite.config.ts). Aucun nom de
 * concours, aucun compteur social et aucune coordonnée inventée n'y figure.
 */
export const SITE_URL = "https://miles-companion.netlify.app";
export const PUBLIC_REPO = "https://github.com/Miles-corp/miles-companion-site";
/** Adresse officielle de contact et de partenariat. */
export const CONTACT_EMAIL = "milescorp.contact@gmail.com";

/** URL publique du cockpit de contrôle de la box (vide = « bientôt disponible »). */
export const CONTROL_BOX_URL = String(
  (import.meta as { env?: Record<string, string> }).env?.VITE_CONTROL_BOX_URL || "",
).trim();
/** Lien de don / cagnotte externe (vide = emplacement « à venir »). */
export const SUPPORT_DONATION_URL = String(
  (import.meta as { env?: Record<string, string> }).env?.VITE_SUPPORT_DONATION_URL || "",
).trim();
/** Endpoint du formulaire de contact (vide = formulaire non relié, aucun envoi). */
export const CONTACT_ENDPOINT = String(
  (import.meta as { env?: Record<string, string> }).env?.VITE_CONTACT_ENDPOINT || "",
).trim();

export const PAGE_TITLE = "MILES — Deux idées. Une ambition commune.";
export const PAGE_DESCRIPTION =
  "MILES réunit une intelligence locale, la Miles Box et Miles Companion : un assistant personnel imaginé par Stan et Adam, en développement. Découvrez le récit, les rendus studio du boîtier et comment contribuer.";

export const SUPPORT_PAGE_TITLE = "Soutenir MILES — Milescorp";
export const SUPPORT_PAGE_DESCRIPTION =
  "Particuliers, entreprises, passionnés : découvrez comment contribuer à MILES. Aucun paiement en ligne, aucune collecte publique, aucun compte requis.";

export const OG_IMAGE = `${SITE_URL}/assets/img/og-miles-box.jpg`;
/** Image de partage pour une origine donnée (production ou préversion). */
export function ogImageFor(siteUrl: string = SITE_URL): string {
  return `${siteUrl}/assets/img/og-miles-box.jpg`;
}
export const OG_IMAGE_ALT =
  "Rendu studio du boîtier bleu Miles Box à côté du titre « Deux idées. Une ambition commune. ».";

/** Rendus studio du prototype : seules images du site public. */
export interface StudioRender {
  id: string;
  title: string;
  caption: string;
  alt: string;
  src: string;
  srcSet: string;
}

function renderSet(name: string): { src: string; srcSet: string } {
  return {
    src: `/assets/img/${name}-960.webp`,
    srcSet: `/assets/img/${name}-480.webp 480w, /assets/img/${name}-960.webp 960w, /assets/img/${name}-1600.webp 1600w`,
  };
}

export const STUDIO_RENDERS: StudioRender[] = [
  {
    id: "boitier",
    title: "Boîtier fermé",
    caption: "Le boîtier bleu imprimé en 3D, vu de trois quarts.",
    alt: "Rendu studio du boîtier Miles Box fermé, bleu, avec le monogramme MILES en relief sur le couvercle.",
    ...renderSet("box-hero-light"),
  },
  {
    id: "couvercle",
    title: "Couvercle",
    caption: "Le monogramme MILES en relief et les ouvertures du couvercle.",
    alt: "Couvercle seul de la Miles Box avec son monogramme MILES en relief.",
    ...renderSet("box-lid-light"),
  },
  {
    id: "coque",
    title: "Coque ouverte",
    caption: "La coque et le couvercle du boîtier, posés côte à côte.",
    alt: "Rendu studio de la coque Miles Box ouverte, posée à côté de son couvercle.",
    ...renderSet("box-inside-light"),
  },
];

/** Sections du récit, dans l'ordre d'affichage. */
export const STORY_SECTIONS = [
  { id: "deux-idees", name: "Deux idées" },
  { id: "createurs", name: "Deux créateurs" },
  { id: "miles-box", name: "La Miles Box" },
  { id: "ecosysteme", name: "L'écosystème MILES" },
  { id: "ensemble", name: "Construire la suite ensemble" },
] as const;

/** Données structurées schema.org de la page, générées depuis ce contenu. */
export function buildStructuredData() {
  const root = `${SITE_URL}/`;
  const org = `${SITE_URL}/#org`;
  const website = `${SITE_URL}/#website`;
  const webpage = `${SITE_URL}/#webpage`;
  const app = `${SITE_URL}/#app`;
  const product = `${SITE_URL}/#product`;
  const images = STUDIO_RENDERS.map((render) => `${SITE_URL}${render.src}`);
  const sections = [
    { id: "mp-hero", name: "Deux idées. Une ambition commune." },
    ...STORY_SECTIONS.map((section) => ({ id: section.id, name: section.name })),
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
        brand: { "@type": "Brand", name: "MILES" },
        sameAs: [PUBLIC_REPO],
        email: CONTACT_EMAIL,
        contactPoint: {
          "@type": "ContactPoint",
          email: CONTACT_EMAIL,
          contactType: "partenariats et contact",
          availableLanguage: ["fr", "en"],
        },
      },
      {
        "@type": "WebSite",
        "@id": website,
        url: root,
        name: "MILES",
        alternateName: ["Miles Box", "Miles Companion", "Milescorp"],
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
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: OG_IMAGE,
          width: 1200,
          height: 630,
        },
        image: images,
        inLanguage: "fr",
        datePublished: "2026-12-16",
        dateModified: "2026-12-20",
        hasPart: sections.map((section) => ({
          "@type": "WebPageElement",
          "@id": `${SITE_URL}/#${section.id}`,
          name: section.name,
          url: `${root}#${section.id}`,
          isPartOf: { "@id": webpage },
        })),
      },
      {
        "@type": "SoftwareApplication",
        "@id": app,
        name: "MILES",
        alternateName: ["Miles Companion", "Miles Box"],
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Web, Linux (prévu)",
        url: root,
        description:
          "Assistant personnel local : échanges textuels et mémoire fonctionnels ; actions sur l'ordinateur annoncées pour une prochaine version. Miles Companion est l'interface de contrôle et de personnalisation en cours de développement.",
        publisher: { "@id": org },
        featureList: [
          "Échanges textuels avec l'assistant (prototype fonctionnel)",
          "Mémoire des informations (prototype fonctionnel)",
          "Interface de contrôle et de personnalisation en construction (Miles Companion)",
        ],
      },
      {
        "@type": "Product",
        "@id": product,
        name: "Miles Box",
        description:
          "Boîtier Miles Box imaginé par Milescorp, conçu en 3D et imprimé. Projet en développement, non commercialisé en décembre 2026.",
        brand: { "@type": "Brand", name: "MILES" },
        manufacturer: { "@id": org },
        image: images,
        url: root,
      },
    ],
  };
}
