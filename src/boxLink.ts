/**
 * Normalisation de l'adresse d'une box Miles Companion.
 *
 * Le site public ne peut pas appeler une box en HTTP local depuis HTTPS
 * (mixed content) : il navigue vers la box. On n'accepte donc que des
 * adresses locales en HTTP, ou des adresses HTTPS (tunnel) explicitement
 * affichées avant la navigation.
 */

export type BoxTarget = {
  /** URL complète à ouvrir (page de connexion ou lien d'appairage). */
  url: string;
  /** Origine de la box, mémorisée dans le navigateur. */
  origin: string;
  /** `pair` = QR d'appairage, `connect` = page de connexion. */
  kind: "pair" | "connect";
};

const PRIVATE_V4 = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
// Plage CGNAT Tailscale 100.64.0.0/10 : adresses privées du tailnet, jamais publiques.
const TAILSCALE_V4 = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;
const HOSTNAME = /^[a-z0-9.-]+$/i;

function isLoopback(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

export function boxTarget(raw: string): BoxTarget {
  let text = raw.trim();
  if (!text) throw new Error("Saisissez l'adresse de la box.");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `http://${text}`;

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error("Adresse invalide. Exemple : 192.168.1.42:8787");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Seules les adresses HTTP locales ou HTTPS sont acceptées.");
  }
  if (url.username || url.password) {
    throw new Error("Une adresse de box ne contient pas d'identifiant.");
  }

  const host = url.hostname.toLowerCase();
  if (
    url.protocol === "http:" &&
    !(isLoopback(host) || PRIVATE_V4.test(host) || TAILSCALE_V4.test(host) || host.endsWith(".local"))
  ) {
    throw new Error(
      "En HTTP, utilisez l'adresse locale ou Tailscale de la box (192.168.x.x, 10.x.x.x, 100.64–127.x.x.x, 127.0.0.1 ou miles.local).",
    );
  }
  if (url.protocol === "http:" && !url.port) {
    url.port = "8787";
  }
  if (url.protocol === "https:" && !HOSTNAME.test(host)) {
    throw new Error("Adresse HTTPS invalide.");
  }

  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/appairer") {
    return { url: url.toString(), origin: url.origin, kind: "pair" };
  }
  return {
    url: new URL("/connexion", url.origin).toString(),
    origin: url.origin,
    kind: "connect",
  };
}

export function storedBox(): string {
  try {
    return window.localStorage.getItem("miles.companion.box") || "";
  } catch {
    return "";
  }
}

export function rememberBox(origin: string): void {
  try {
    window.localStorage.setItem("miles.companion.box", origin);
  } catch {
    /* stockage refusé : la navigation reste possible */
  }
}

export function forgetBox(): void {
  try {
    window.localStorage.removeItem("miles.companion.box");
  } catch {
    /* stockage refusé */
  }
}
