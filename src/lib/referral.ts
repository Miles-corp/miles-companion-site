/**
 * Compte une visite arrivée par un lien de partage `?ref=CODE`, quelle que
 * soit la page d'arrivée (présentation ou /connexion), puis retire le
 * paramètre de l'adresse.
 */
import { getVisitorId, registerReferralVisit, SHARE_CODE_RE } from "./publicApi";

const SUPPORT_CODE_KEY = "miles.support.code.v1";
const REF_SENT_KEY = "miles.ref.sent.v2";

/** Code de soutien anonyme gardé dans le navigateur (aucun compte, aucun e-mail). */
export function readOwnCode(): string | null {
  try {
    const raw = window.localStorage.getItem(SUPPORT_CODE_KEY);
    return raw && SHARE_CODE_RE.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function rememberOwnCode(code: string): void {
  try {
    window.localStorage.setItem(SUPPORT_CODE_KEY, code);
  } catch {
    /* stockage refusé : le lien reste valable pour cette visite */
  }
}

function stripRef(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("ref")) return;
  url.searchParams.delete("ref");
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

export function captureReferralFromUrl(): void {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("ref");
  if (!raw) return;
  const code = raw.trim().toUpperCase();
  if (!SHARE_CODE_RE.test(code) || readOwnCode() === code) {
    stripRef();
    return;
  }

  const visitor = getVisitorId();
  const sentKey = `${code}:${visitor}`;
  try {
    if (window.localStorage.getItem(REF_SENT_KEY) === sentKey) {
      stripRef();
      return;
    }
  } catch {
    /* stockage refusé : le serveur dédoublonne par visiteur */
  }

  void registerReferralVisit(code, visitor)
    .then(() => {
      try {
        window.localStorage.setItem(REF_SENT_KEY, sentKey);
      } catch {
        /* rien à mémoriser */
      }
      stripRef();
    })
    .catch(() => {
      /* compteur indisponible : la page reste utilisable */
    });
}
