import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Lightbulb,
  Loader2,
  Mail,
  RefreshCw,
  Send,
} from "lucide-react";
import {
  errorMessage,
  fetchVotes,
  isPublicApiError,
  submitIdea,
} from "../lib/publicApi";
import {
  IDEA_BODY_MAX,
  IDEA_BODY_MIN,
  IDEA_TITLE_MAX,
  IDEA_TITLE_MIN,
  validateIdeaDraft,
  type IdeaDraftErrors,
} from "../lib/ideas";
import { GoogleAuthLink } from "./GoogleAuthLink";
import { isValidEmail } from "../lib/mailbox";
import {
  clearIdeaDraft,
  markIdeaSubmitted,
  onIdentity,
  readIdeaDraft,
  saveIdeaDraft,
  wasIdeaSubmittedSince,
} from "../lib/publicEvents";
import { PSEUDO_MAX } from "../lib/supporterCard";

type FormErrors = IdeaDraftErrors & { email?: string };

type Stage = "form" | "awaiting" | "submitted";

const RESEND_DELAY_SECONDS = 30;

/**
 * Formulaire « Proposer une idée » : titre 5–120, texte 20–2 000, pseudo
 * facultatif, e-mail uniquement si l'identité n'est pas déjà vérifiée.
 * Si une vérification e-mail est requise, le formulaire attend le clic dans
 * l'e-mail (étapes + lien d'aperçu local si fourni) puis confirme l'envoi à
 * la relecture. Aucune publication automatique, aucun exemple fictif.
 */
export function IdeaForm({
  verified,
  googleAuth = false,
  onSubmitted,
}: {
  verified: boolean;
  googleAuth?: boolean;
  onSubmitted?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pseudo, setPseudo] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState<"submit" | "resend" | null>(null);
  const [stage, setStage] = useState<Stage>("form");
  const [awaiting, setAwaiting] = useState<{
    email: string;
    message: string;
    localVerifyUrl?: string;
    at: number;
  } | null>(null);
  const [submitted, setSubmitted] = useState<{ message: string } | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const titleId = useId();
  const bodyId = useId();
  const pseudoId = useId();
  const emailId = useId();
  const titleErrorId = useId();
  const bodyErrorId = useId();
  const pseudoErrorId = useId();
  const emailErrorId = useId();
  const onSubmittedRef = useRef(onSubmitted);
  onSubmittedRef.current = onSubmitted;

  // Brouillon conservé le temps d'une vérification Google (navigation plein page).
  useEffect(() => {
    const draft = readIdeaDraft();
    if (!draft) return;
    clearIdeaDraft();
    setTitle((current) => current || draft.title);
    setBody((current) => current || draft.body);
    setPseudo((current) => current || draft.pseudo);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  // La proposition n'est déclarée transmise que si la confirmation d'e-mail a
  // réellement créé l'idée (événement même onglet ou marqueur partagé entre
  // onglets). Le simple cookie `verified` peut venir d'un autre parcours.
  useEffect(() => {
    if (stage !== "awaiting" || !awaiting) return undefined;
    const markSubmitted = () => {
      setStage("submitted");
      setSubmitted({
        message:
          "Votre adresse est vérifiée et votre proposition a été transmise à la relecture. Elle n'apparaît pas encore publiquement : chaque proposition est relue avant publication.",
      });
      setAwaiting(null);
      setTitle("");
      setBody("");
      setPseudo("");
      setEmail("");
      clearIdeaDraft();
      onSubmittedRef.current?.();
    };
    if (verified && wasIdeaSubmittedSince(awaiting.at)) {
      markSubmitted();
      return undefined;
    }
    return onIdentity((detail) => {
      if (detail.ideaSubmitted) {
        markIdeaSubmitted();
        markSubmitted();
      }
    });
  }, [stage, verified, awaiting]);

  const verifyAndSend = useCallback(
    async (mode: "submit" | "resend", emailOverride?: string) => {
      if (submitting) return;
      const cleanEmail = (emailOverride ?? email).trim();
      const validation = validateIdeaDraft({ title, body, pseudo });
      const nextErrors: FormErrors = { ...validation.errors };
      if (!verified && !isValidEmail(cleanEmail)) {
        nextErrors.email = "Indiquez une adresse e-mail valide pour recevoir le lien de vérification.";
      }
      setErrors(nextErrors);
      setError("");
      if (!validation.ok || nextErrors.email) {
        if (mode === "submit") setStage("form");
        return;
      }
      setSubmitting(mode);
      try {
        const result = await submitIdea({
          title: validation.value.title,
          body: validation.value.body,
          pseudo: validation.value.pseudo ?? undefined,
          email: verified ? undefined : cleanEmail,
        });
        if (result.verificationRequired) {
          setAwaiting({
            email: cleanEmail,
            message:
              result.message ||
              "Un e-mail de vérification vient d'être envoyé. Cliquez sur le lien qu'il contient pour transmettre votre proposition.",
            localVerifyUrl: result.localVerifyUrl,
            at: Date.now(),
          });
          setStage("awaiting");
          setCooldown(RESEND_DELAY_SECONDS);
        } else {
          setSubmitted({
            message:
              result.message ||
              "Votre proposition a été envoyée à la relecture. Elle n'apparaît pas encore publiquement : chaque proposition est relue avant publication.",
          });
          setStage("submitted");
          setAwaiting(null);
          setTitle("");
          setBody("");
          setPseudo("");
          setEmail("");
          clearIdeaDraft();
          onSubmittedRef.current?.();
        }
      } catch (err) {
        if (isPublicApiError(err) && err.retryAfter) setCooldown(err.retryAfter);
        setError(
          mode === "resend"
            ? errorMessage(err, "L'e-mail n'a pas pu être renvoyé. Réessayez dans un instant.")
            : errorMessage(err, "Votre proposition n'a pas pu être envoyée. Réessayez dans un instant."),
        );
      } finally {
        setSubmitting(null);
      }
    },
    [body, email, pseudo, submitting, title, verified],
  );

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void verifyAndSend("submit");
  }

  // Pendant l'attente : vérifie si l'adresse vient d'être confirmée ailleurs.
  useEffect(() => {
    if (stage !== "awaiting" || !awaiting) return undefined;
    let stopped = false;
    const check = async () => {
      try {
        const next = await fetchVotes();
        if (stopped) return;
        if (next.verified && wasIdeaSubmittedSince(awaiting.at)) {
          setStage("submitted");
          setSubmitted({
            message:
              "Votre adresse est vérifiée et votre proposition a été transmise à la relecture. Elle n'apparaît pas encore publiquement : chaque proposition est relue avant publication.",
          });
          setAwaiting(null);
          setTitle("");
          setBody("");
          setPseudo("");
          setEmail("");
          clearIdeaDraft();
          onSubmittedRef.current?.();
        }
      } catch {
        /* prochain tick */
      }
    };
    const timer = window.setInterval(() => void check(), 2500);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [stage, awaiting]);

  if (stage === "submitted" && submitted) {
    return (
      <div className="mp-idea-success" role="status" aria-live="polite">
        <span className="mp-idea-success-icon" aria-hidden="true">
          <CheckCircle2 size={22} />
        </span>
        <div>
          <h4>Proposition envoyée à la relecture</h4>
          <p>{submitted.message}</p>
          <button
            type="button"
            className="mp-btn mp-btn--ghost"
            onClick={() => {
              setSubmitted(null);
              setStage("form");
              setError("");
              setErrors({});
            }}
          >
            <Lightbulb size={15} aria-hidden="true" />
            Proposer une autre idée
          </button>
        </div>
      </div>
    );
  }

  if (stage === "awaiting" && awaiting) {
    return (
      <div className="mp-awaiting mp-idea-awaiting">
        <p className="mp-awaiting-title">Dernière étape : confirmez votre adresse e-mail</p>
        <p className="mp-modal-lead">
          Un lien de vérification vient d'être envoyé à <strong>{awaiting.email}</strong>. Un clic
          suffit : votre proposition est transmise à la relecture, et votre adresse reste
          vérifiée pour proposer ou soutenir d'autres idées.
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
            <span>Cliquez sur le lien de vérification contenu dans le message.</span>
          </li>
          <li>
            <span aria-hidden="true">3</span>
            <span>
              Votre proposition part en relecture. Cette fenêtre se met à jour automatiquement
              une fois l'adresse confirmée.
            </span>
          </li>
        </ol>
        {awaiting.localVerifyUrl ? (
          <a className="mp-btn mp-btn--primary" href={awaiting.localVerifyUrl}>
            <Mail size={15} aria-hidden="true" />
            Ouvrir le lien de vérification (aperçu local)
          </a>
        ) : null}
        <p className="mp-awaiting-note">
          Lien valable 30 minutes, à usage unique. Pensez à vérifier les spams. Aucun compte ni
          mot de passe n'est nécessaire.
        </p>
        {awaiting.message ? (
          <p className="mp-form-note" role="status" aria-live="polite">
            {awaiting.message}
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
            onClick={() => void verifyAndSend("resend", awaiting.email)}
            disabled={submitting !== null || cooldown > 0}
          >
            {submitting === "resend" ? (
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
              setStage("form");
              setAwaiting(null);
              setError("");
            }}
            disabled={submitting !== null}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Modifier ma proposition
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="mp-idea-form" onSubmit={handleSubmit} noValidate>
      <div className="mp-field">
        <label htmlFor={titleId}>
          <span>Titre</span>
          <span className="mp-field-count" aria-hidden="true">
            {title.length}/{IDEA_TITLE_MAX}
          </span>
        </label>
        <input
          id={titleId}
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={IDEA_TITLE_MAX}
          placeholder="Ex. : un mode mémoire partagée"
          required
          disabled={submitting !== null}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? titleErrorId : undefined}
        />
        {errors.title ? (
          <p className="mp-field-error" id={titleErrorId} role="alert">
            {errors.title}
          </p>
        ) : (
          <p className="mp-field-hint">{IDEA_TITLE_MIN} à {IDEA_TITLE_MAX} caractères.</p>
        )}
      </div>

      <div className="mp-field">
        <label htmlFor={bodyId}>
          <span>Votre idée</span>
          <span className="mp-field-count" aria-hidden="true">
            {body.length}/{IDEA_BODY_MAX}
          </span>
        </label>
        <textarea
          id={bodyId}
          rows={5}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={IDEA_BODY_MAX}
          placeholder="Décrivez l'usage, le problème résolu, ce qui serait utile…"
          required
          disabled={submitting !== null}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? bodyErrorId : undefined}
        />
        {errors.body ? (
          <p className="mp-field-error" id={bodyErrorId} role="alert">
            {errors.body}
          </p>
        ) : (
          <p className="mp-field-hint">{IDEA_BODY_MIN} à {IDEA_BODY_MAX} caractères.</p>
        )}
      </div>

      <div className="mp-field">
        <label htmlFor={pseudoId}>
          <span>Prénom ou pseudo (facultatif)</span>
          <span className="mp-field-count" aria-hidden="true">
            {pseudo.length}/{PSEUDO_MAX}
          </span>
        </label>
        <input
          id={pseudoId}
          type="text"
          value={pseudo}
          onChange={(event) => setPseudo(event.target.value)}
          maxLength={PSEUDO_MAX}
          placeholder="Camille"
          autoComplete="nickname"
          disabled={submitting !== null}
          aria-invalid={errors.pseudo ? true : undefined}
          aria-describedby={errors.pseudo ? pseudoErrorId : undefined}
        />
        {errors.pseudo ? (
          <p className="mp-field-error" id={pseudoErrorId} role="alert">
            {errors.pseudo}
          </p>
        ) : (
          <p className="mp-field-hint">
            Affiché avec l'idée s'il est renseigné ; sinon «&nbsp;Visiteur vérifié&nbsp;».
          </p>
        )}
      </div>

      {!verified ? (
        <div className="mp-field">
          <label htmlFor={emailId}>
            <span>E-mail (pour vérifier, jamais public)</span>
          </label>
          <input
            id={emailId}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="vous@exemple.fr"
            autoComplete="email"
            required
            disabled={submitting !== null}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? emailErrorId : undefined}
          />
          {errors.email ? (
            <p className="mp-field-error" id={emailErrorId} role="alert">
              {errors.email}
            </p>
          ) : (
            <p className="mp-field-hint">
              Sert uniquement à confirmer votre adresse. Elle n'est jamais affichée publiquement
              et aucun compte n'est créé.
            </p>
          )}
        </div>
      ) : (
        <p className="mp-field-hint mp-idea-verified-note">
          Adresse e-mail déjà vérifiée sur cet appareil : inutile de la saisir.
        </p>
      )}

      {error ? (
        <p className="mp-form-error" role="alert">
          {error}
        </p>
      ) : null}

      <button type="submit" className="mp-btn mp-btn--primary" disabled={submitting !== null}>
        {submitting === "submit" ? (
          <Loader2 size={15} className="mp-spin" aria-hidden="true" />
        ) : (
          <Send size={15} aria-hidden="true" />
        )}
        Envoyer pour relecture
      </button>

      {!verified && googleAuth ? (
        <>
          <div className="mp-auth-sep" role="separator" aria-label="ou">
            <span>ou</span>
          </div>
          <GoogleAuthLink
            next="idea"
            className="mp-idea-google"
            onClick={() => saveIdeaDraft({ title, body, pseudo })}
          />
          <p className="mp-field-hint">
            Vérification immédiate avec votre compte Google. Votre brouillon est conservé sur cet
            appareil le temps de la vérification.
          </p>
        </>
      ) : null}
      <p className="mp-form-fine">
        Chaque proposition est relue avant publication : elle n'apparaît jamais automatiquement.
        Les soutiens d'idées sont indépendants du soutien général à MILES. Envoi de l'e-mail de
        vérification : Brevo.
      </p>
    </form>
  );
}
