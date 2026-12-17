/** Met à jour les balises de la page courante (SPA) pour Google et les partages. */
import { SITE_URL } from "../content/presentation";

export interface PageSeo {
  title: string;
  description: string;
  canonical: string;
  image?: string;
}

function setMeta(attribute: "name" | "property", key: string, content: string): void {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

function setCanonical(href: string): void {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!element) {
    element = document.createElement("link");
    element.rel = "canonical";
    document.head.appendChild(element);
  }
  element.href = href;
}

/**
 * Origine du site : celle du canonical déjà présent dans la page (généré au
 * build, ou adapté par l'hébergeur pour une préversion), sinon la production.
 */
export function siteBase(): string {
  if (typeof document !== "undefined") {
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical?.href) {
      try {
        return new URL(canonical.href).origin;
      } catch {
        /* balise invalide : on garde l'adresse par défaut */
      }
    }
  }
  return SITE_URL;
}

export function applySeo({ title, description, canonical, image }: PageSeo): void {
  if (typeof document === "undefined") return;
  document.title = title;
  setMeta("name", "description", description);
  setCanonical(canonical);
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", description);
  setMeta("property", "og:url", canonical);
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", description);
  if (image) {
    setMeta("property", "og:image", image);
    setMeta("name", "twitter:image", image);
  }
}
