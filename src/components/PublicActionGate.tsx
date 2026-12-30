import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { PublicModal } from "./PublicModal";
import { SupporterCard } from "./SupporterCard";
import {
  confirmCardRecovery,
  confirmIdentity,
  confirmVoteToken,
  fetchCard,
  fetchVotes,
  isPublicApiError,
  sendVote,
  supportIdea,
  updatePseudo,
} from "../lib/publicApi";
import type { SupporterCardData, VoteCounts } from "../lib/publicApi";
import {
  clearPendingIdeaSupport,
  clearPendingVote,
  emitIdentity,
  emitRecoverRequest,
  emitResendRequest,
  emitVotes,
  markIdeaSubmitted,
  readPendingIdeaSupport,
  readPendingVote,
} from "../lib/publicEvents";
import { validatePseudo } from "../lib/supporterCard";
import "../pages/presentation.css";
import "../pages/cinematic.css";

type TokenGateKind = "confirmation" | "recuperation" | "verification";
type GateKind = TokenGateKind | "google";

const GATE_PARAMS: readonly TokenGateKind[] = ["confirmation", "recuperation", "verification"];

const KIND_EYEBROW: Record<GateKind, string> = {
  confirmation: "Soutien vérifié",
  recuperation: "Carte de soutien",
  verification: "Vérification e-mail",
  google: "Vérification Google",
};

interface GateErrorInfo {
  code: string;
  title: string;
  message: string;
  /** Bouton utile en plus de « Retour au site ». */
  action?: "retry" | "resend" | "recover" | "participate";
}

interface GateSuccess {
  kind: GateKind;
  card: SupporterCardData | null;
  counts: VoteCounts | null;
  alreadyConfirmed: boolean;
  ideaSubmitted: boolean;
  supportReplayed: boolean;
  /** Vrai si le vote choisi avant Google vient d'être rejoué avec succès. */
  votedNow: boolean;
}

type GateState =
  | { phase: "loading"; kind: GateKind }
  | { phase: "success"; kind: GateKind; success: GateSuccess }
  | { phase: "error"; kind: GateKind; error: GateErrorInfo; token: string };

function parseGateParams(
  search: string,
): { kind: GateKind; token: string; reason: string } | null {
  const params = new URLSearchParams(search);
  for (const kind of GATE_PARAMS) {
    const token = params.get(kind);
    if (token && token.trim()) return { kind, token: token.trim(), reason: "" };
  }
  const google = (params.get("google") || "").trim().toLowerCase();
  if (google === "ok" || google === "error") {
    return {
      kind: "google",
      token: google,
      reason: (params.get("reason") || "").trim().toLowerCase(),
    };
  }
  return null;
}

/** Retire les paramètres de validation de l'URL sans recharger la page. */
function cleanGateUrl(): void {
  try {
    const url = new URL(window.location.href);
    for (const key of GATE_PARAMS) url.searchParams.delete(key);
    url.searchParams.delete("google");
    url.searchParams.delete("reason");
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", next || "/");
  } catch {
    /* URL inchangée : la popup reste utilisable */
  }
}

function prefersReducedMotion(): boolean {
  if (typeof document !== "undefined" && document.documentElement.dataset.motion === "reduce") {
    return true;
  }
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

function scrollToId(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
  const focusTarget =
    target.querySelector<HTMLElement>("[data-autofocus], button, input, a[href]") ?? target;
  if (focusTarget && typeof focusTarget.focus === "function") {
    window.setTimeout(
      () => focusTarget.focus({ preventScroll: true }),
      prefersReducedMotion() ? 0 : 450,
    );
  }
}

function goToParticipation(): void {
  if (window.location.pathname === "/" || window.location.pathname === "/presentation") {
    scrollToId("participer");
    return;
  }
  window.location.assign("/#participer");
}

function describeError(kind: GateKind, error: unknown): GateErrorInfo {
  if (isPublicApiError(error)) {
    if (error.code === "expired") {
      return {
        code: "expired",
        title: "Ce lien a expiré",
        message:
          kind === "recuperation"
            ? "Les liens de récupération sont valables 30 minutes. Demandez-en un nouveau depuis la section de soutien."
            : "Les liens de confirmation sont valables 30 minutes. Demandez-en un nouveau depuis le site : cela ne prend qu'un instant.",
        action: kind === "recuperation" ? "recover" : kind === "confirmation" ? "resend" : "participate",
      };
    }
    if (error.code === "used") {
      return {
        code: "used",
        title: "Ce lien a déjà été utilisé ou n'est plus valide",
        message:
          kind === "recuperation"
            ? "Ce lien de récupération a déjà servi ou n'est plus reconnu. Si votre carte a été récupérée sur cet appareil, elle apparaît dans la section de soutien ; sinon, demandez un nouveau lien."
            : kind === "confirmation"
              ? "Ce lien a déjà servi ou n'est plus reconnu. Si votre confirmation est enregistrée, votre carte apparaît dans la section de soutien ; sinon, vous pouvez la récupérer par e-mail."
              : "Ce lien de vérification a déjà servi ou n'est plus reconnu. Si votre adresse est confirmée, vous pouvez participer directement depuis le site.",
        action: kind === "verification" ? "participate" : "recover",
      };
    }
    if (error.code === "invalid") {
      return {
        code: "invalid",
        title: "Ce lien n'est pas valide",
        message:
          "Le lien est incomplet ou altéré. Demandez un nouveau lien depuis le site pour continuer.",
        action: kind === "recuperation" ? "recover" : kind === "confirmation" ? "resend" : "participate",
      };
    }
    if (error.status === 429) {
      return {
        code: "rate_limited",
        title: "Trop de tentatives",
        message:
          error.message || "Patientez quelques instants avant de redemander un lien depuis le site.",
        action: "resend",
      };
    }
    if (error.status === 0 || error.status >= 500) {
      return {
        code: "unavailable",
        title: "Service momentanément indisponible",
        message:
          "Le serveur n'a pas pu répondre. Votre lien n'a peut-être pas été consommé : vous pouvez réessayer, ou demander un nouveau lien depuis le site.",
        action: "retry",
      };
    }
    return {
      code: error.code,
      title: "La validation n'a pas abouti",
      message: error.message,
      action: kind === "verification" ? "participate" : "resend",
    };
  }
  return {
    code: "error",
    title: "La validation n'a pas abouti",
    message:
      "Une erreur inattendue est survenue. Réessayez, ou demandez un nouveau lien depuis le site.",
    action: "resend",
  };
}

function describeGoogleError(reason: string): GateErrorInfo {
  switch (reason) {
    case "state":
      return {
        code: "state",
        title: "Session Google expirée ou invalide",
        message:
          "La connexion avec Google a expiré ou a déjà été utilisée. Relancez « Continuer avec Google » depuis le site pour réessayer.",
      };
    case "denied":
      return {
        code: "denied",
        title: "Connexion Google annulée",
        message:
          "Vous avez annulé la connexion Google. Vous pouvez réessayer ou choisir la vérification par e-mail.",
      };
    case "unverified":
      return {
        code: "unverified",
        title: "Adresse Google non vérifiée",
        message:
          "L'adresse e-mail de ce compte Google n'est pas vérifiée. Utilisez un autre compte Google ou la vérification par e-mail.",
      };
    case "invalid":
      return {
        code: "invalid",
        title: "Réponse Google incomplète",
        message: "Google n'a pas renvoyé les informations nécessaires. Réessayez depuis le site.",
      };
    default:
      return {
        code: reason || "exchange",
        title: "La vérification Google n'a pas abouti",
        message:
          "Google n'a pas pu confirmer votre adresse pour le moment. Réessayez dans un instant ou utilisez la vérification par e-mail.",
      };
  }
}

/**
 * Porte d'action globale du site public : les liens reçus par e-mail arrivent
 * sur /soutenir?confirmation=<token> (ou ?recuperation=, ?verification=).
 * Ce composant lit le paramètre, nettoie l'URL, appelle l'API JSON puis
 * affiche une popup modale de remerciement / carte / confirmation, sans
 * jamais naviguer vers une page de validation séparée.
 */
export function PublicActionGate() {
  const [gate, setGate] = useState<GateState | null>(null);
  const processedRef = useRef(false);

  const runGate = useCallback(async (kind: TokenGateKind, token: string) => {
    setGate({ phase: "loading", kind });
    try {
      if (kind === "confirmation") {
        const result = await confirmVoteToken(token);
        let counts: VoteCounts | null = null;
        try {
          counts = await fetchVotes();
        } catch {
          counts = null;
        }
        if (counts) emitVotes(counts);
        const card = result.card ?? counts?.card ?? null;
        emitIdentity({ focus: "support" });
        setGate({
          phase: "success",
          kind,
          success: {
            kind,
            card,
            counts,
            alreadyConfirmed: false,
            ideaSubmitted: false,
            supportReplayed: false,
            votedNow: false,
          },
        });
        return;
      }

      if (kind === "recuperation") {
        const result = await confirmCardRecovery(token);
        let counts: VoteCounts | null = null;
        try {
          counts = await fetchVotes();
        } catch {
          counts = null;
        }
        if (counts) emitVotes(counts);
        const card = result.card ?? counts?.card ?? null;
        emitIdentity({ focus: "support" });
        setGate({
          phase: "success",
          kind,
          success: {
            kind,
            card,
            counts,
            alreadyConfirmed: false,
            ideaSubmitted: false,
            supportReplayed: false,
            votedNow: false,
          },
        });
        return;
      }

      // verification : confirme l'identité (idée ou soutien d'idée en attente).
      const result = await confirmIdentity(token);
      let supportReplayed = false;
      const pending = readPendingIdeaSupport();
      if (pending) {
        try {
          await supportIdea(pending.ideaId, pending.support);
          supportReplayed = true;
        } catch {
          supportReplayed = false;
        }
        clearPendingIdeaSupport();
      }
      let counts: VoteCounts | null = null;
      try {
        counts = await fetchVotes();
      } catch {
        counts = null;
      }
      if (counts) emitVotes(counts);
      if (result.ideaSubmitted) markIdeaSubmitted();
      emitIdentity({
        ideaSubmitted: Boolean(result.ideaSubmitted),
        supportReplayed: supportReplayed && pending
          ? { ideaId: pending.ideaId, supported: pending.support }
          : null,
        focus: result.ideaSubmitted ? "ideas" : "support",
      });
      setGate({
        phase: "success",
        kind,
        success: {
          kind,
          card: null,
          counts,
          alreadyConfirmed: false,
          ideaSubmitted: Boolean(result.ideaSubmitted),
          supportReplayed,
          votedNow: false,
        },
      });
    } catch (error) {
      // Un lien déjà utilisé peut correspondre à une confirmation déjà prise
      // en compte sur cet appareil : on montre alors directement la carte.
      if (isPublicApiError(error) && error.code === "used") {
        try {
          if (kind === "confirmation") {
            const counts = await fetchVotes();
            if (counts.verified && counts.card) {
              emitVotes(counts);
              setGate({
                phase: "success",
                kind,
                success: {
                  kind,
                  card: counts.card,
                  counts,
                  alreadyConfirmed: true,
                  ideaSubmitted: false,
                  supportReplayed: false,
                  votedNow: false,
                },
              });
              return;
            }
          } else if (kind === "recuperation") {
            const { card } = await fetchCard();
            if (card) {
              let counts: VoteCounts | null = null;
              try {
                counts = await fetchVotes();
              } catch {
                counts = null;
              }
              if (counts) emitVotes(counts);
              emitIdentity({ focus: "support" });
              setGate({
                phase: "success",
                kind,
                success: {
                  kind,
                  card,
                  counts,
                  alreadyConfirmed: true,
                  ideaSubmitted: false,
                  supportReplayed: false,
                  votedNow: false,
                },
              });
              return;
            }
          } else {
            const counts = await fetchVotes();
            if (counts.verified) {
              emitVotes(counts);
              emitIdentity({ focus: "ideas" });
              setGate({
                phase: "success",
                kind,
                success: {
                  kind,
                  card: counts.card,
                  counts,
                  alreadyConfirmed: true,
                  ideaSubmitted: false,
                  supportReplayed: false,
                  votedNow: false,
                },
              });
              return;
            }
          }
        } catch {
          /* on retombe sur le message « déjà utilisé » */
        }
      }
      setGate({ phase: "error", kind, error: describeError(kind, error), token });
    }
  }, []);

  /**
   * Retour du callback Google (/carte?google=ok ou ?google=error&reason=…).
   * Le cookie `miles_verified` est déjà posé par le serveur ; on recharge
   * l'état réel, on rejoue le vote ou le soutien d'idée mis en attente avant
   * la redirection, puis la popup affiche le résultat.
   */
  const runGoogleGate = useCallback(async (status: string, reason: string) => {
    if (status !== "ok") {
      setGate({
        phase: "error",
        kind: "google",
        error: describeGoogleError(reason),
        token: "error",
      });
      return;
    }
    setGate({ phase: "loading", kind: "google" });
    try {
      let counts = await fetchVotes();
      if (!counts.verified) {
        setGate({
          phase: "error",
          kind: "google",
          error: {
            code: "unverified",
            title: "Vérification Google non confirmée",
            message:
              "Votre adresse n'a pas pu être vérifiée sur cet appareil. Relancez « Continuer avec Google » depuis le site.",
          },
          token: "error",
        });
        return;
      }

      let votedNow = false;
      let card = counts.card ?? null;
      const pendingVote = readPendingVote();
      if (pendingVote) {
        clearPendingVote();
        try {
          const next = await sendVote(pendingVote.vote);
          counts = next;
          card = next.card ?? null;
          votedNow = true;
          if (pendingVote.pseudo) {
            const pseudoCheck = validatePseudo(pendingVote.pseudo);
            if (pseudoCheck.ok && pseudoCheck.value) {
              try {
                const renamed = await updatePseudo(pseudoCheck.value);
                if (renamed.card) {
                  card = renamed.card;
                  counts = { ...counts, card: renamed.card };
                }
              } catch {
                /* pseudo facultatif : le vote et la carte restent valides */
              }
            }
          }
        } catch {
          /* l'identité reste vérifiée ; l'avis pourra être redonné d'un clic */
        }
      }

      let supportReplayed = false;
      const pendingSupport = readPendingIdeaSupport();
      if (pendingSupport) {
        try {
          await supportIdea(pendingSupport.ideaId, pendingSupport.support);
          supportReplayed = true;
        } catch {
          supportReplayed = false;
        }
        clearPendingIdeaSupport();
      }

      emitVotes(counts);
      emitIdentity({
        supportReplayed:
          supportReplayed && pendingSupport
            ? { ideaId: pendingSupport.ideaId, supported: pendingSupport.support }
            : null,
        focus: "support",
      });
      setGate({
        phase: "success",
        kind: "google",
        success: {
          kind: "google",
          card,
          counts,
          alreadyConfirmed: false,
          ideaSubmitted: false,
          supportReplayed,
          votedNow,
        },
      });
    } catch {
      setGate({
        phase: "error",
        kind: "google",
        error: describeGoogleError("exchange"),
        token: "error",
      });
    }
  }, []);

  useEffect(() => {
    if (processedRef.current) return;
    const parsed = parseGateParams(window.location.search);
    if (!parsed) return;
    processedRef.current = true;
    // Le paramètre reste dans l'URL pendant l'appel : en cas d'échec réseau,
    // un rechargement (F5) permet de réessayer sans perdre le jeton.
    if (parsed.kind === "google") {
      void runGoogleGate(parsed.token, parsed.reason);
    } else {
      void runGate(parsed.kind, parsed.token);
    }
  }, [runGate, runGoogleGate]);

  // URL nettoyée dès que le résultat est définitif (succès ou erreur non
  // réessayable) ; on la conserve uniquement pour une erreur réseau "retry".
  useEffect(() => {
    if (!gate) return;
    if (gate.phase === "success") cleanGateUrl();
    else if (gate.phase === "error" && gate.error.action !== "retry") cleanGateUrl();
  }, [gate]);

  if (!gate) return null;

  const close = () => {
    cleanGateUrl();
    setGate(null);
  };

  if (gate.phase === "loading") {
    return (
      <PublicModal eyebrow={KIND_EYEBROW[gate.kind]} title="Validation de votre lien…" size="sm">
        <p className="mp-modal-lead mp-gate-loading" role="status" aria-live="polite">
          <Loader2 size={18} className="mp-spin" aria-hidden="true" />
          Validation de votre lien en cours…
        </p>
      </PublicModal>
    );
  }

  if (gate.phase === "error") {
    const { error, kind, token } = gate;
    const handleAction = () => {
      if (kind === "google") return;
      if (error.action === "retry") {
        void runGate(kind, token);
        return;
      }
      if (error.action === "recover") {
        close();
        if (window.location.pathname === "/carte") {
          emitRecoverRequest();
          scrollToId("avis");
        } else {
          window.location.assign("/carte#avis");
        }
        return;
      }
      if (error.action === "participate") {
        close();
        goToParticipation();
        return;
      }
      // resend : retourne au panneau de la page dediee pour redemander un lien.
      close();
      if (window.location.pathname === "/carte") {
        if (kind === "recuperation") {
          emitRecoverRequest();
        } else {
          emitResendRequest({ kind });
        }
        scrollToId("avis");
      } else {
        window.location.assign("/carte#avis");
      }
    };

    const actionLabel =
      error.action === "retry"
        ? "Réessayer"
        : error.action === "recover"
          ? "Récupérer ma carte"
          : error.action === "participate"
            ? "Aller à la participation"
            : kind === "recuperation"
              ? "Redemander un lien"
              : kind === "confirmation"
                ? "Redemander un lien"
                : "Aller à la participation";

    return (
      <PublicModal
        eyebrow={KIND_EYEBROW[kind]}
        title={error.title}
        onClose={close}
        size="sm"
      >
        <div className="mp-form-stack">
          <p className="mp-modal-lead">{error.message}</p>
          <div className="mp-modal-actions">
            {error.action ? (
              <button type="button" className="mp-btn mp-btn--primary" onClick={handleAction}>
                {actionLabel}
              </button>
            ) : null}
            <button type="button" className="mp-btn mp-btn--ghost" onClick={close}>
              Retour au site
            </button>
          </div>
        </div>
      </PublicModal>
    );
  }

  const { success } = gate;
  const { kind } = success;

  function updateCard(next: SupporterCardData) {
    const nextCounts = success.counts ? { ...success.counts, card: next } : null;
    setGate({
      phase: "success",
      kind,
      success: { ...success, card: next, counts: nextCounts },
    });
    if (nextCounts) emitVotes(nextCounts);
  }

  if (kind === "google") {
    const voted = success.votedNow;
    const title = voted
      ? "Merci, votre voix est enregistrée."
      : "Merci, votre adresse e-mail est vérifiée.";
    const lead = voted
      ? "Votre carte de soutien est prête. Elle porte votre numéro permanent ; gardez-la, téléchargez-la ou retrouvez-la plus tard avec votre e-mail."
      : success.card
        ? "Votre adresse est vérifiée. Votre carte de soutien reste disponible dans la section de soutien."
        : "Vous pouvez maintenant voter, proposer une idée ou soutenir celles des autres. Aucun compte ni mot de passe n'est nécessaire.";
    return (
      <PublicModal
        eyebrow={KIND_EYEBROW.google}
        title={title}
        onClose={close}
        size={success.card ? "xl" : "md"}
      >
        <div className="mp-gate-success">
          <p className="mp-modal-lead">{lead}</p>
          {success.supportReplayed ? (
            <p className="mp-form-note">Votre soutien à une idée a été enregistré.</p>
          ) : null}
          {success.card ? (
            <SupporterCard card={success.card} onCardChange={updateCard} />
          ) : null}
          <div className="mp-modal-actions mp-gate-actions">
            {voted ? (
              <>
                <button
                  type="button"
                  className="mp-btn mp-btn--primary"
                  onClick={() => {
                    close();
                    if (window.location.pathname === "/carte") {
                      scrollToId("avis");
                    } else if (
                      window.location.pathname === "/" ||
                      window.location.pathname === "/soutenir"
                    ) {
                      scrollToId("soutenir-miles");
                    }
                  }}
                >
                  Continuer vers le site
                </button>
                <button
                  type="button"
                  className="mp-btn mp-btn--ghost"
                  onClick={() => {
                    close();
                    if (window.location.pathname === "/carte") {
                      emitResendRequest({ kind: "confirmation" });
                      scrollToId("avis");
                    } else {
                      window.location.assign("/carte#avis");
                    }
                  }}
                >
                  Modifier ou retirer mon avis
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="mp-btn mp-btn--primary"
                  onClick={() => {
                    close();
                    goToParticipation();
                  }}
                >
                  Continuer vers la participation
                </button>
                <button type="button" className="mp-btn mp-btn--ghost" onClick={close}>
                  Retour au site
                </button>
              </>
            )}
          </div>
          <p className="mp-form-fine">
            Vérification assurée par Google OpenID Connect. Votre adresse e-mail n'est jamais
            affichée sur la carte ni publiquement.
          </p>
        </div>
      </PublicModal>
    );
  }

  if (kind === "verification") {
    const title = success.alreadyConfirmed
      ? "Votre adresse e-mail est déjà vérifiée"
      : "Merci, votre adresse e-mail est vérifiée.";
    const lines: string[] = [];
    if (success.alreadyConfirmed) {
      lines.push("Vous pouvez proposer une idée et soutenir celles des autres, sans créer de compte.");
    } else if (success.ideaSubmitted && success.supportReplayed) {
      lines.push("Votre proposition a été envoyée à la relecture : elle sera publiée après modération.");
      lines.push("Votre soutien à une idée a également été enregistré.");
    } else if (success.ideaSubmitted) {
      lines.push(
        "Votre proposition a été envoyée à la relecture. Chaque idée est relue avant publication : elle apparaîtra dans la liste une fois validée.",
      );
    } else if (success.supportReplayed) {
      lines.push(
        "Votre soutien à une idée a été enregistré. Vous pouvez retirer votre soutien ou proposer une idée à votre tour.",
      );
    } else {
      lines.push(
        "Vous pouvez maintenant proposer une idée et soutenir celles des autres. Aucun compte ni mot de passe n'est nécessaire.",
      );
    }
    return (
      <PublicModal eyebrow={KIND_EYEBROW.verification} title={title} onClose={close} size="md">
        <div className="mp-form-stack">
          {lines.map((line) => (
            <p className="mp-modal-lead" key={line}>
              {line}
            </p>
          ))}
          <div className="mp-modal-actions">
            <button
              type="button"
              className="mp-btn mp-btn--primary"
              onClick={() => {
                close();
                goToParticipation();
              }}
            >
              Continuer vers la participation
            </button>
            <button type="button" className="mp-btn mp-btn--ghost" onClick={close}>
              Retour au site
            </button>
          </div>
        </div>
      </PublicModal>
    );
  }

  const isRecovery = kind === "recuperation";
  const title = isRecovery
    ? success.alreadyConfirmed
      ? "Votre carte est déjà disponible sur cet appareil."
      : "Votre carte est de retour."
    : success.alreadyConfirmed
      ? "Votre soutien est déjà confirmé."
      : "Merci, votre voix est enregistrée.";
  const lead = isRecovery
    ? "Votre carte de soutien a été récupérée sur cet appareil. Elle reste disponible dans la section de soutien, avec son numéro permanent."
    : "Votre carte de soutien est prête. Elle porte votre numéro permanent ; gardez-la, téléchargez-la ou retrouvez-la plus tard avec votre e-mail.";

  return (
    <PublicModal eyebrow={KIND_EYEBROW[kind]} title={title} onClose={close} size="xl">
      <div className="mp-gate-success">
        <p className="mp-modal-lead">{lead}</p>
        {success.card ? (
          <SupporterCard card={success.card} onCardChange={updateCard} />
        ) : (
          <p className="mp-form-note">
            Votre carte n'a pas pu être chargée maintenant : retrouvez-la depuis la section de
            soutien, ou récupérez-la par e-mail sur un autre appareil.
          </p>
        )}
        <div className="mp-modal-actions mp-gate-actions">
          <button
            type="button"
            className="mp-btn mp-btn--primary"
            onClick={() => {
              close();
              if (window.location.pathname === "/carte") {
                scrollToId("avis");
              } else if (window.location.pathname === "/" || window.location.pathname === "/soutenir") {
                scrollToId("soutenir-miles");
              }
            }}
          >
            Continuer vers le site
          </button>
          <button
            type="button"
            className="mp-btn mp-btn--ghost"
            onClick={() => {
              close();
              if (window.location.pathname === "/carte") {
                emitResendRequest({ kind: "confirmation" });
                scrollToId("avis");
              } else {
                window.location.assign("/carte#avis");
              }
            }}
          >
            Modifier ou retirer mon avis
          </button>
        </div>
        <p className="mp-form-fine">
          Votre adresse e-mail n'est jamais affichée sur la carte ni publiquement. Service
          d'envoi des liens : Brevo.
        </p>
      </div>
    </PublicModal>
  );
}

export default PublicActionGate;
