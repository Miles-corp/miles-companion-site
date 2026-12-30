/**
 * Événements fenêtre internes au site public pour synchroniser les blocs
 * (panneau de soutien, transition troisième carte, idées, porte d'action).
 */
import type { VoteChoice, VoteCounts } from "./publicApi";

export const PUBLIC_EVENT_VOTES = "miles:vote";
export const PUBLIC_EVENT_IDENTITY = "miles:identity";
/** Demande d'ouvrir la popup de récupération de carte (depuis PublicActionGate). */
export const PUBLIC_EVENT_RECOVER = "miles:recover";
/** Demande de revenir au bloc de soutien / participation (lien expiré…). */
export const PUBLIC_EVENT_RESEND = "miles:resend";

export interface IdentityEventDetail {
  ideaSubmitted?: boolean;
  /** Soutien d'idée rejoué automatiquement après vérification. */
  supportReplayed?: { ideaId: string; supported: boolean; supportCount?: number } | null;
  /** Action à effectuer après fermeture de la popup (ex. « idea »). */
  focus?: "ideas" | "support" | null;
}

export interface ResendEventDetail {
  kind: "confirmation" | "recuperation" | "verification";
}

function dispatch(name: string, detail?: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {
    /* environnement sans CustomEvent : les composants se resynchronisent au focus */
  }
}

export function emitVotes(counts: VoteCounts): void {
  dispatch(PUBLIC_EVENT_VOTES, counts);
}

export function onVotes(handler: (counts: VoteCounts) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<VoteCounts>).detail;
    if (detail && typeof detail === "object") handler(detail);
  };
  window.addEventListener(PUBLIC_EVENT_VOTES, listener);
  return () => window.removeEventListener(PUBLIC_EVENT_VOTES, listener);
}

export function emitIdentity(detail: IdentityEventDetail = {}): void {
  dispatch(PUBLIC_EVENT_IDENTITY, detail);
}

export function onIdentity(handler: (detail: IdentityEventDetail) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<IdentityEventDetail>).detail;
    handler(detail && typeof detail === "object" ? detail : {});
  };
  window.addEventListener(PUBLIC_EVENT_IDENTITY, listener);
  return () => window.removeEventListener(PUBLIC_EVENT_IDENTITY, listener);
}

export function emitRecoverRequest(): void {
  dispatch(PUBLIC_EVENT_RECOVER);
}

export function onRecoverRequest(handler: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = () => handler();
  window.addEventListener(PUBLIC_EVENT_RECOVER, listener);
  return () => window.removeEventListener(PUBLIC_EVENT_RECOVER, listener);
}

export function emitResendRequest(detail: ResendEventDetail): void {
  dispatch(PUBLIC_EVENT_RESEND, detail);
}

export function onResendRequest(handler: (detail: ResendEventDetail) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<ResendEventDetail>).detail;
    if (detail && typeof detail === "object") handler(detail);
  };
  window.addEventListener(PUBLIC_EVENT_RESEND, listener);
  return () => window.removeEventListener(PUBLIC_EVENT_RESEND, listener);
}

/** Action « soutenir une idée » mise en attente le temps de vérifier l'e-mail. */
export interface PendingIdeaSupport {
  ideaId: string;
  support: boolean;
  at: number;
}

export const PENDING_SUPPORT_KEY = "miles.pendingIdeaSupport.v1";
const PENDING_TTL_MS = 45 * 60 * 1000;

export function savePendingIdeaSupport(ideaId: string, support: boolean): void {
  try {
    const payload: PendingIdeaSupport = { ideaId, support, at: Date.now() };
    window.localStorage.setItem(PENDING_SUPPORT_KEY, JSON.stringify(payload));
  } catch {
    /* stockage indisponible : l'action sera simplement à refaire */
  }
}

export function readPendingIdeaSupport(): PendingIdeaSupport | null {
  try {
    const raw = window.localStorage.getItem(PENDING_SUPPORT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingIdeaSupport> | null;
    if (
      !parsed ||
      typeof parsed.ideaId !== "string" ||
      typeof parsed.support !== "boolean" ||
      typeof parsed.at !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.at > PENDING_TTL_MS) {
      window.localStorage.removeItem(PENDING_SUPPORT_KEY);
      return null;
    }
    return { ideaId: parsed.ideaId, support: parsed.support, at: parsed.at };
  } catch {
    return null;
  }
}

export function clearPendingIdeaSupport(): void {
  try {
    window.localStorage.removeItem(PENDING_SUPPORT_KEY);
  } catch {
    /* rien à faire */
  }
}

/**
 * Vote choisi dans la popup avant une vérification Google (navigation plein
 * page) : rejoué automatiquement au retour sur /carte?google=ok.
 */
export interface PendingVoteIntent {
  vote: VoteChoice;
  pseudo?: string | null;
  at: number;
}

export const PENDING_VOTE_KEY = "miles.pendingVote.v1";
const PENDING_VOTE_TTL_MS = 20 * 60 * 1000;

export function savePendingVote(vote: VoteChoice, pseudo?: string | null): void {
  try {
    const cleaned = typeof pseudo === "string" ? pseudo.trim() : "";
    const payload: PendingVoteIntent = {
      vote,
      pseudo: cleaned ? cleaned : null,
      at: Date.now(),
    };
    window.localStorage.setItem(PENDING_VOTE_KEY, JSON.stringify(payload));
  } catch {
    /* stockage indisponible : l'avis sera simplement à recliquer après vérification */
  }
}

export function readPendingVote(): PendingVoteIntent | null {
  try {
    const raw = window.localStorage.getItem(PENDING_VOTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingVoteIntent> | null;
    if (
      !parsed ||
      (parsed.vote !== "up" && parsed.vote !== "down") ||
      typeof parsed.at !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.at > PENDING_VOTE_TTL_MS) {
      window.localStorage.removeItem(PENDING_VOTE_KEY);
      return null;
    }
    return {
      vote: parsed.vote,
      pseudo: typeof parsed.pseudo === "string" ? parsed.pseudo : null,
      at: parsed.at,
    };
  } catch {
    return null;
  }
}

export function clearPendingVote(): void {
  try {
    window.localStorage.removeItem(PENDING_VOTE_KEY);
  } catch {
    /* rien à faire */
  }
}

/**
 * Brouillon d'idée conservé pendant une vérification Google (navigation
 * plein page), restauré au retour sur le formulaire.
 */
export interface PendingIdeaDraft {
  title: string;
  body: string;
  pseudo: string;
  at: number;
}

export const IDEA_DRAFT_KEY = "miles.ideaDraft.v1";
const IDEA_DRAFT_TTL_MS = 45 * 60 * 1000;

export function saveIdeaDraft(draft: {
  title: string;
  body: string;
  pseudo: string;
}): void {
  try {
    const payload: PendingIdeaDraft = {
      title: draft.title,
      body: draft.body,
      pseudo: draft.pseudo,
      at: Date.now(),
    };
    window.localStorage.setItem(IDEA_DRAFT_KEY, JSON.stringify(payload));
  } catch {
    /* stockage indisponible : le brouillon reste à ressaisir */
  }
}

export function readIdeaDraft(): { title: string; body: string; pseudo: string } | null {
  try {
    const raw = window.localStorage.getItem(IDEA_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingIdeaDraft> | null;
    if (
      !parsed ||
      typeof parsed.title !== "string" ||
      typeof parsed.body !== "string" ||
      typeof parsed.pseudo !== "string" ||
      typeof parsed.at !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.at > IDEA_DRAFT_TTL_MS) {
      window.localStorage.removeItem(IDEA_DRAFT_KEY);
      return null;
    }
    return { title: parsed.title, body: parsed.body, pseudo: parsed.pseudo };
  } catch {
    return null;
  }
}

export function clearIdeaDraft(): void {
  try {
    window.localStorage.removeItem(IDEA_DRAFT_KEY);
  } catch {
    /* rien à faire */
  }
}

/**
 * Marqueur partagé entre onglets : posé uniquement quand la confirmation
 * d'e-mail a réellement transmis une proposition d'idée (réponse serveur
 * `ideaSubmitted: true`). Le formulaire d'idée ne se fie pas au seul cookie
 * `verified`, qui peut provenir d'un autre parcours.
 */
export const IDEA_SUBMITTED_KEY = "miles.ideaSubmitted.v1";

export function markIdeaSubmitted(): void {
  try {
    window.localStorage.setItem(IDEA_SUBMITTED_KEY, String(Date.now()));
  } catch {
    /* stockage indisponible : le formulaire le verra via l'événement même onglet */
  }
}

export function wasIdeaSubmittedSince(since: number): boolean {
  try {
    const raw = Number(window.localStorage.getItem(IDEA_SUBMITTED_KEY));
    return Number.isFinite(raw) && raw >= since;
  } catch {
    return false;
  }
}
