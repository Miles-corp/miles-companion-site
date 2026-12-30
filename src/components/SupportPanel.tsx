import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { GoogleAuthLink } from "./GoogleAuthLink";
import { PublicModal } from "./PublicModal";
import { SupporterCard } from "./SupporterCard";
import {
  errorMessage,
  fetchVotes,
  isPublicApiError,
  recoverCard,
  requestVoteConfirmation,
  sendVote,
} from "../lib/publicApi";
import type { VoteChoice, VoteCounts, VoteValue } from "../lib/publicApi";
import { isValidEmail, mailboxFor } from "../lib/mailbox";
import { PSEUDO_MAX, validatePseudo } from "../lib/supporterCard";
import {
  emitVotes,
  onIdentity,
  onRecoverRequest,
  onResendRequest,
  onVotes,
  savePendingVote,
} from "../lib/publicEvents";

type LoadState = "loading" | "ready" | "error";

const RESEND_DELAY_SECONDS = 30;

/* ---------- Popup de confirmation par e-mail (avis) ---------- */

function VoteRequestModal({
  chosenVote,
  onClose,
  onConfirmed,
  googleAuth,
}: {
  chosenVote: VoteChoice;
  onClose: () => void;
  onConfirmed: (counts: VoteCounts) => void;
  googleAuth: boolean;
}) {
  const [email, setEmail] = useState("");
  const [pseudo, setPseudo] = useState("");
  const [pending, setPending] = useState<"request" | "resend" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [awaiting, setAwaiting] = useState<{
    email: string;
    localConfirmUrl?: string;
    mailboxLabel?: string;
    mailboxUrl?: string;
  } | null>(null);
  const emailId = useId();
  const pseudoId = useId();
  const pseudoHintId = useId();
  const confirmationRef = useRef(onConfirmed);
  confirmationRef.current = onConfirmed;

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  // Pendant l'attente : vérifie régulièrement si l'avis est confirmé (lien
  // ouvert dans un autre onglet, un autre appareil ou via PublicActionGate).
  useEffect(() => {
    if (!awaiting) return undefined;
    let stopped = false;
    const check = async () => {
      try {
        const next = await fetchVotes();
        if (stopped) return;
        if (next.verified && next.myVote) confirmationRef.current(next);
      } catch {
        /* nouvel essai au prochain tick */
      }
    };
    const timer = window.setInterval(() => void check(), 2500);
    const onFocus = () => void check();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [awaiting]);

  async function sendRequest(isResend: boolean) {
    if (pending) return;
    const cleanEmail = email.trim();
    if (!isValidEmail(cleanEmail)) {
      setError("Entrez une adresse e-mail valide (par exemple vous@exemple.fr).");
      return;
    }
    const pseudoCheck = validatePseudo(pseudo);
    if (!pseudoCheck.ok) {
      setError(pseudoCheck.error);
      return;
    }
    const provider = mailboxFor(cleanEmail);
    let mailWindow: Window | null = null;
    if (!isResend && provider && typeof window !== "undefined") {
      try {
        mailWindow = window.open("about:blank", "_blank");
      } catch {
        mailWindow = null;
      }
    }
    setPending(isResend ? "resend" : "request");
    setError("");
    setNotice("");
    try {
      const result = await requestVoteConfirmation(cleanEmail, chosenVote, pseudoCheck.value);
      const local = Boolean(result.localConfirmUrl);
      if (mailWindow && mailWindow !== window) {
        try {
          if (result.sent && !local && provider) {
            mailWindow.opener = null;
            mailWindow.location.href = provider.url;
          } else {
            mailWindow.close();
          }
        } catch {
          /* onglet déjà fermé */
        }
      }
      setAwaiting({
        email: result.email || cleanEmail,
        localConfirmUrl: result.localConfirmUrl,
        mailboxLabel: provider?.label,
        mailboxUrl: provider?.url,
      });
      setNotice(result.message || "Un e-mail de confirmation vient d'être envoyé.");
      setCooldown(RESEND_DELAY_SECONDS);
    } catch (err) {
      if (mailWindow && mailWindow !== window) {
        try {
          mailWindow.close();
        } catch {
          /* déjà fermé */
        }
      }
      if (isPublicApiError(err) && err.retryAfter) setCooldown(err.retryAfter);
      setError(
        errorMessage(err, "La demande de confirmation n'a pas pu aboutir. Réessayez dans un instant."),
      );
    } finally {
      setPending(null);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void sendRequest(false);
  }

  const choiceLabel = chosenVote === "up" ? "J'aime" : "J'aime pas";

  return (
    <PublicModal
      eyebrow="Soutien vérifié · sans compte"
      title={
        <>
          Confirmez votre avis{" "}
          <span className="mp-like-modal-choice">«&nbsp;{choiceLabel}&nbsp;»</span>
        </>
      }
      onClose={onClose}
      closeDisabled={pending !== null}
      size="md"
    >
      {awaiting ? (
        <div className="mp-awaiting">
          <p className="mp-awaiting-title">
            Dernière étape : cliquez sur le lien reçu par e-mail
          </p>
          <p className="mp-modal-lead">
            Un clic suffit : votre carte de soutien s'affiche directement dans le navigateur, et
            cette fenêtre se met à jour toute seule.
          </p>
          <ol className="mp-like-steps">
            <li>
              <span aria-hidden="true">1</span>
              <span>
                Ouvrez votre boîte mail <strong>{awaiting.email}</strong>.
              </span>
            </li>
            <li>
              <span aria-hidden="true">2</span>
              <span>
                Cliquez sur le bouton <strong>«&nbsp;Confirmer mon soutien&nbsp;»</strong> dans le
                message reçu.
              </span>
            </li>
            <li>
              <span aria-hidden="true">3</span>
              <span>
                Votre carte personnelle s'affiche avec son numéro permanent ; revenez ici, votre
                avis et votre carte sont déjà à jour.
              </span>
            </li>
          </ol>
          {awaiting.localConfirmUrl ? (
            <a className="mp-btn mp-btn--primary mp-awaiting-link" href={awaiting.localConfirmUrl}>
              <Mail size={15} aria-hidden="true" />
              Ouvrir le lien de confirmation (aperçu local)
            </a>
          ) : null}
          {awaiting.mailboxUrl && !awaiting.localConfirmUrl ? (
            <a
              className="mp-btn mp-btn--ghost mp-awaiting-link"
              href={awaiting.mailboxUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Mail size={15} aria-hidden="true" />
              {awaiting.mailboxLabel || "Ouvrir ma boîte mail"}
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          ) : null}
          <p className="mp-awaiting-note">
            Le lien est valable 30 minutes et ne fonctionne qu'une seule fois. Pensez à vérifier
            les spams si vous ne voyez pas le message. En attente de confirmation… cette fenêtre
            se met à jour automatiquement.
          </p>
          {notice ? (
            <p className="mp-form-note" role="status" aria-live="polite">
              {notice}
            </p>
          ) : null}
          {error ? (
            <p className="mp-form-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="mp-awaiting-actions">
            <button
              type="button"
              className="mp-link-btn"
              onClick={() => void sendRequest(true)}
              disabled={pending !== null || cooldown > 0}
            >
              {pending === "resend" ? (
                <Loader2 size={13} className="mp-spin" aria-hidden="true" />
              ) : (
                <RefreshCw size={13} aria-hidden="true" />
              )}
              {cooldown > 0 ? `Renvoyer l'e-mail (${cooldown} s)` : "Renvoyer l'e-mail"}
            </button>
            <button
              type="button"
              className="mp-link-btn"
              onClick={() => {
                setAwaiting(null);
                setNotice("");
                setError("");
              }}
              disabled={pending !== null}
            >
              <ArrowLeft size={13} aria-hidden="true" />
              Modifier l'adresse
            </button>
          </div>
        </div>
      ) : (
        <form className="mp-form-stack" onSubmit={handleSubmit} noValidate>
          <p className="mp-modal-lead">
            Pour compter votre avis une seule fois, confirmez simplement votre adresse e-mail.
            Aucun mot de passe, aucun compte à créer. Vous recevrez un lien à usage unique valable
            30 minutes.
          </p>
          <label className="mp-field" htmlFor={emailId}>
            <span>Adresse e-mail</span>
            <input
              id={emailId}
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="vous@exemple.fr"
              autoComplete="email"
              disabled={pending !== null}
              data-autofocus
            />
          </label>
          <label className="mp-field" htmlFor={pseudoId}>
            <span>Prénom ou pseudonyme (facultatif, affiché sur la carte)</span>
            <input
              id={pseudoId}
              type="text"
              value={pseudo}
              onChange={(event) => setPseudo(event.target.value)}
              maxLength={PSEUDO_MAX}
              placeholder="Camille"
              autoComplete="nickname"
              disabled={pending !== null}
              aria-describedby={pseudoHintId}
            />
          </label>
          <p className="mp-field-hint" id={pseudoHintId}>
            2 à 24 caractères, ou laissez vide pour afficher «&nbsp;Soutien MILES&nbsp;». Votre
            e-mail n'apparaît jamais sur la carte ni publiquement.
          </p>
          {notice ? (
            <p className="mp-form-note" role="status" aria-live="polite">
              {notice}
            </p>
          ) : null}
          {error ? (
            <p className="mp-form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="mp-btn mp-btn--primary" disabled={pending !== null}>
            {pending === "request" ? (
              <Loader2 size={15} className="mp-spin" aria-hidden="true" />
            ) : (
              <Mail size={15} aria-hidden="true" />
            )}
            Recevoir le lien de confirmation
          </button>
          {googleAuth ? (
            <>
              <div className="mp-auth-sep" role="separator" aria-label="ou">
                <span>ou</span>
              </div>
              <GoogleAuthLink
                next="vote"
                onClick={() => savePendingVote(chosenVote, pseudo)}
              />
              <p className="mp-form-fine">
                Vérification immédiate avec votre compte Google, sans lien à ouvrir. Votre avis
                choisi sera enregistré à votre retour.
              </p>
            </>
          ) : null}
          <p className="mp-form-fine">
            Votre adresse sert uniquement à vérifier votre avis et à récupérer votre carte sur un
            autre appareil. Service d'envoi : Brevo.
          </p>
          <div className="mp-modal-actions">
            <button
              type="button"
              className="mp-btn mp-btn--ghost"
              onClick={onClose}
              disabled={pending !== null}
            >
              Annuler
            </button>
          </div>
        </form>
      )}
    </PublicModal>
  );
}

/* ---------- Popup de récupération de carte sur un autre appareil ---------- */

function RecoverCardModal({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{
    email: string;
    message: string;
    localRecoverUrl?: string;
  } | null>(null);
  const emailId = useId();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const cleanEmail = email.trim();
    if (!isValidEmail(cleanEmail)) {
      setError("Entrez l'adresse e-mail utilisée lors de votre soutien.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const result = await recoverCard(cleanEmail);
      setSent({
        email: cleanEmail,
        message:
          result.message ||
          "Si un soutien est enregistré pour cette adresse, un lien de récupération vient d'être envoyé.",
        localRecoverUrl: result.localRecoverUrl,
      });
    } catch (err) {
      setError(errorMessage(err, "La demande de récupération n'a pas pu aboutir. Réessayez."));
    } finally {
      setPending(false);
    }
  }

  return (
    <PublicModal
      eyebrow="Carte de soutien"
      title="Récupérer ma carte sur un autre appareil"
      onClose={pending ? undefined : onClose}
      closeDisabled={pending}
      size="sm"
    >
      {sent ? (
        <div className="mp-form-stack">
          <p className="mp-modal-lead">{sent.message}</p>
          <p className="mp-form-fine">
            Si un soutien correspond à <strong>{sent.email}</strong>, le lien reçu par e-mail est
            valable 30 minutes et ne fonctionne qu'une seule fois. Pensez à vérifier les spams.
            Aucun e-mail n'apparaît sur la carte.
          </p>
          {sent.localRecoverUrl ? (
            <a className="mp-btn mp-btn--primary" href={sent.localRecoverUrl}>
              <Mail size={15} aria-hidden="true" />
              Ouvrir le lien de récupération (aperçu local)
            </a>
          ) : null}
          <div className="mp-modal-actions">
            <button type="button" className="mp-btn mp-btn--ghost" onClick={onClose}>
              Fermer
            </button>
            <button
              type="button"
              className="mp-btn mp-btn--ghost"
              onClick={() => {
                setSent(null);
                setError("");
              }}
            >
              Utiliser une autre adresse
            </button>
          </div>
        </div>
      ) : (
        <form className="mp-form-stack" onSubmit={handleSubmit} noValidate>
          <p className="mp-modal-lead">
            Indiquez l'adresse e-mail utilisée lors de votre soutien. Si une carte existe pour
            cette adresse, un lien de récupération vous est envoyé. La réponse est la même que
            l'adresse soit connue ou non.
          </p>
          <label className="mp-field" htmlFor={emailId}>
            <span>Adresse e-mail</span>
            <input
              id={emailId}
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="vous@exemple.fr"
              autoComplete="email"
              disabled={pending}
              data-autofocus
            />
          </label>
          {error ? (
            <p className="mp-form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="mp-btn mp-btn--primary" disabled={pending}>
            {pending ? (
              <Loader2 size={15} className="mp-spin" aria-hidden="true" />
            ) : (
              <Mail size={15} aria-hidden="true" />
            )}
            Recevoir le lien de récupération
          </button>
          <p className="mp-form-fine">
            Le lien est valable 30 minutes et ne fonctionne qu'une seule fois. Aucun compte ni
            mot de passe n'est nécessaire.
          </p>
          <div className="mp-modal-actions">
            <button
              type="button"
              className="mp-btn mp-btn--ghost"
              onClick={onClose}
              disabled={pending}
            >
              Annuler
            </button>
          </div>
        </form>
      )}
    </PublicModal>
  );
}

/* ---------- Panneau de soutien ---------- */

/**
 * Panneau « Soutenir MILES » : avantages affichés avant tout champ e-mail,
 * boutons J'aime / J'aime pas avec compteurs vérifiés, vérification par e-mail
 * sans compte ni mot de passe, puis carte personnelle et récupération.
 */
export function SupportPanel({
  className = "",
  onCountsChange,
}: {
  className?: string;
  onCountsChange?: (counts: VoteCounts) => void;
}) {
  const reduceMotion = useReducedMotion();
  const [counts, setCounts] = useState<VoteCounts | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [pending, setPending] = useState<VoteValue | "request" | "resend" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [voteModal, setVoteModal] = useState<{ vote: VoteChoice } | null>(null);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const headingId = useId();
  const onCountsChangeRef = useRef(onCountsChange);
  onCountsChangeRef.current = onCountsChange;

  const applyCounts = useCallback((next: VoteCounts, broadcast = true) => {
    setCounts(next);
    setState("ready");
    onCountsChangeRef.current?.(next);
    if (broadcast) emitVotes(next);
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setState("loading");
      try {
        const next = await fetchVotes();
        applyCounts(next);
      } catch {
        if (!silent) setState("error");
      }
    },
    [applyCounts],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Synchronisation avec PublicActionGate (confirmation, récupération, vérification).
  useEffect(() => {
    const offVotes = onVotes((next) => {
      if (!next || typeof next.up !== "number" || typeof next.down !== "number") return;
      applyCounts(next, false);
      if (next.verified && next.myVote) setVoteModal(null);
    });
    const offIdentity = onIdentity(() => {
      void load(true);
    });
    const offRecover = onRecoverRequest(() => {
      setRecoverOpen(true);
    });
    const offResend = onResendRequest((detail) => {
      if (detail.kind === "recuperation") {
        setRecoverOpen(true);
        return;
      }
      if (detail.kind === "confirmation") {
        setNotice(
          "Choisissez à nouveau votre avis ci-dessus pour recevoir un nouveau lien de confirmation.",
        );
        document.getElementById("mp-vote-up")?.focus();
      }
    });
    return () => {
      offVotes();
      offIdentity();
      offRecover();
      offResend();
    };
  }, [applyCounts, load]);

  const handleConfirmed = useCallback(
    (next: VoteCounts) => {
      applyCounts(next);
      setVoteModal(null);
      setError("");
      setNotice("Votre avis est confirmé. Votre carte de soutien est prête ci-dessous.");
    },
    [applyCounts],
  );

  async function submitVote(vote: VoteValue) {
    if (pending) return;
    setPending(vote);
    setNotice("");
    setError("");
    try {
      const next = await sendVote(vote);
      applyCounts(next);
      setNotice(
        vote === "none"
          ? "Votre avis a été retiré."
          : vote === "up"
            ? "Merci, votre avis « J'aime » est enregistré."
            : "Merci, votre avis « J'aime pas » est enregistré.",
      );
    } catch (err) {
      if (isPublicApiError(err) && (err.status === 401 || err.status === 403)) {
        setError(
          "Votre vérification n'est plus active. Choisissez à nouveau votre avis pour recevoir un nouveau lien.",
        );
      } else {
        setError(
          errorMessage(err, "Votre avis n'a pas pu être enregistré. Réessayez dans un instant."),
        );
      }
      try {
        applyCounts(await fetchVotes(), false);
      } catch {
        /* état conservé */
      }
    } finally {
      setPending(null);
    }
  }

  function onVoteClick(choice: VoteChoice) {
    if (!counts || pending) return;
    if (!counts.verified) {
      setVoteModal({ vote: choice });
      setError("");
      setNotice("");
      return;
    }
    void submitVote(counts.myVote === choice ? "none" : choice);
  }

  const ready = state === "ready" && counts !== null;
  const up = counts?.up ?? 0;
  const down = counts?.down ?? 0;
  const total = counts?.total ?? up + down;
  const myVote = counts?.myVote ?? null;

  let summary = "Chargement des avis vérifiés…";
  if (state === "error") summary = "Les avis vérifiés ne sont pas joignables pour le moment.";
  if (ready && total === 0) {
    summary = "Aucun avis vérifié pour l'instant. Le vôtre peut être le premier.";
  }
  if (ready && total > 0) {
    summary = `${up} « J'aime » · ${down} « J'aime pas » — avis vérifiés`;
  }

  const consideredChoice = counts?.myVote === "up" || counts?.myVote === "down" ? counts.myVote : null;

  return (
    <section
      className={`mp-support-panel${className ? ` ${className}` : ""}`}
      aria-labelledby={headingId}
    >
      <div className="mp-support-intro">
        <p className="mp-eyebrow">Soutenir MILES</p>
        <h3 id={headingId} className="mp-support-heading">
          Une voix vérifiée, une carte qui reste.
        </h3>
        <p className="mp-support-lead">
          Un assistant personnel local, un boîtier qui prend forme, une aventure encore ouverte.
          Votre avis vérifié mesure l'intérêt pour le projet et nous aide à savoir ce qui compte
          pour vous.
        </p>
        <ul className="mp-support-benefits" aria-label="Ce que permet un avis vérifié">
          <li>Une voix comptée une seule fois par adresse e-mail vérifiée, sans compte ni mot de passe.</li>
          <li>
            Une carte personnelle numérotée, téléchargeable en PNG et récupérable sur un autre
            appareil.
          </li>
          <li>Un avis que vous pouvez modifier ou retirer à tout moment.</li>
          <li>Avis positif ou négatif : les deux sont utiles et affichés séparément.</li>
        </ul>
        <p className="mp-support-fine">
          Votre adresse e-mail n'est jamais affichée sur la carte ni publiquement. Elle sert
          uniquement à vérifier votre avis et à récupérer votre carte. Envoi des liens par e-mail
          via Brevo.
        </p>
      </div>

      <div className="mp-support-action">
        <div className="mp-like-actions" role="group" aria-label="Votre avis sur MILES">
          <motion.button
            type="button"
            id="mp-vote-up"
            className={`mp-like-btn mp-like-btn--up${myVote === "up" ? " is-picked" : ""}`}
            onClick={() => onVoteClick("up")}
            disabled={!ready || pending !== null}
            aria-pressed={myVote === "up"}
            title={
              myVote === "up"
                ? "Retirer mon avis « J'aime »"
                : "Donner mon avis « J'aime » (vérifié par e-mail)"
            }
            whileTap={reduceMotion ? undefined : { scale: 0.97 }}
          >
            <span className="mp-like-icon">
              {pending === "up" || (pending === "none" && myVote === "up") ? (
                <Loader2 size={22} className="mp-spin" aria-hidden="true" />
              ) : (
                <ThumbsUp size={22} aria-hidden="true" />
              )}
            </span>
            <span className="mp-like-label">J'aime</span>
            <strong className="mp-like-count" id="mp-vote-up-count">
              {ready ? up : "-"}
            </strong>
          </motion.button>

          <motion.button
            type="button"
            id="mp-vote-down"
            className={`mp-like-btn mp-like-btn--down${myVote === "down" ? " is-picked" : ""}`}
            onClick={() => onVoteClick("down")}
            disabled={!ready || pending !== null}
            aria-pressed={myVote === "down"}
            title={
              myVote === "down"
                ? "Retirer mon avis « J'aime pas »"
                : "Donner mon avis « J'aime pas » (vérifié par e-mail)"
            }
            whileTap={reduceMotion ? undefined : { scale: 0.97 }}
          >
            <span className="mp-like-icon">
              {pending === "down" || (pending === "none" && myVote === "down") ? (
                <Loader2 size={22} className="mp-spin" aria-hidden="true" />
              ) : (
                <ThumbsDown size={22} aria-hidden="true" />
              )}
            </span>
            <span className="mp-like-label">J'aime pas</span>
            <strong className="mp-like-count" id="mp-vote-down-count">
              {ready ? down : "-"}
            </strong>
          </motion.button>
        </div>

        <p className="mp-like-status" role="status" aria-live="polite">
          {summary}
        </p>

        {notice ? (
          <p className="mp-like-notice" role="status" aria-live="polite">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="mp-like-error" role="alert">
            {error}
          </p>
        ) : null}

        {ready && counts?.verified ? (
          <div className="mp-support-verified">
            <div className="mp-support-verified-head">
              <p className="mp-like-verified">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Adresse e-mail vérifiée · un seul avis compté</span>
              </p>
              {consideredChoice ? (
                <button
                  type="button"
                  className="mp-link-btn"
                  onClick={() => void submitVote("none")}
                  disabled={pending !== null}
                >
                  Retirer mon avis
                </button>
              ) : null}
            </div>
            {counts.card ? (
              <SupporterCard
                card={counts.card}
                onCardChange={(next) => {
                  applyCounts({ ...counts, card: next });
                }}
              />
            ) : (
              <p className="mp-like-help">
                Votre adresse est vérifiée. Exprimez un avis ci-dessus pour recevoir votre carte
                de soutien personnelle.
              </p>
            )}
            <div className="mp-support-secondary">
              <button
                type="button"
                className="mp-link-btn mp-recover-link"
                onClick={() => {
                  setError("");
                  setNotice("");
                  setRecoverOpen(true);
                }}
              >
                <Mail size={13} aria-hidden="true" />
                Récupérer ma carte sur un autre appareil
              </button>
              {counts.card ? (
                <p className="mp-support-recover-note">
                  Un lien discret par e-mail permet de retrouver votre carte sur un autre
                  appareil, sans compte.
                </p>
              ) : null}
            </div>
          </div>
        ) : ready ? (
          <p className="mp-like-help">
            Choisissez « J'aime » ou « J'aime pas » : un e-mail de confirmation vous est envoyé,
            puis votre carte s'affiche directement. Aucun compte ni mot de passe. Cliquez à
            nouveau sur le même bouton pour retirer votre avis, ou sur l'autre pour en changer.
          </p>
        ) : null}

        {state === "error" ? (
          <button type="button" className="mp-link-btn" onClick={() => void load()}>
            <RefreshCw size={13} aria-hidden="true" />
            Réessayer
          </button>
        ) : null}
      </div>

      {voteModal ? (
        <VoteRequestModal
          chosenVote={voteModal.vote}
          onClose={() => setVoteModal(null)}
          onConfirmed={handleConfirmed}
          googleAuth={Boolean(counts?.googleAuth)}
        />
      ) : null}
      {recoverOpen ? <RecoverCardModal onClose={() => setRecoverOpen(false)} /> : null}
    </section>
  );
}
