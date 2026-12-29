import { useId, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { Download, Loader2, PenLine } from "lucide-react";
import SpotlightCard from "./fx/SpotlightCard/SpotlightCard";
import { PublicModal } from "./PublicModal";
import { downloadSupporterCardPng } from "../lib/exportCard";
import { errorMessage, updatePseudo } from "../lib/publicApi";
import type { SupporterCardData } from "../lib/publicApi";
import {
  buildSupporterCardView,
  validatePseudo,
  PSEUDO_MAX,
} from "../lib/supporterCard";

export type SupporterCardInput = Pick<SupporterCardData, "number" | "pseudo" | "confirmedAt"> &
  Partial<SupporterCardData>;

export interface SupporterCardProps {
  card: SupporterCardInput;
  /** « full » : carte complète avec actions ; « compact » : rappel visuel sans actions. */
  variant?: "full" | "compact";
  /** Affiche les boutons télécharger / modifier le pseudo (vrai par défaut en full). */
  showActions?: boolean;
  /** Appelé après une modification réussie du pseudo (carte mise à jour renvoyée par l'API). */
  onCardChange?: (card: SupporterCardData) => void;
  className?: string;
}

function PseudoModal({
  initialPseudo,
  onClose,
  onSaved,
}: {
  initialPseudo: string | null;
  onClose: () => void;
  onSaved: (card: SupporterCardData) => void;
}) {
  const [value, setValue] = useState(initialPseudo ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inputId = useId();
  const hintId = useId();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const validation = validatePseudo(value);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await updatePseudo(validation.value);
      onSaved(result.card);
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Le pseudo n'a pas pu être enregistré. Réessayez dans un instant."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PublicModal
      eyebrow="Carte de soutien"
      title="Modifier mon pseudo"
      onClose={onClose}
      closeDisabled={saving}
      size="sm"
    >
      <form className="mp-form-stack" onSubmit={handleSubmit} noValidate>
        <p className="mp-modal-lead">
          Le pseudo est facultatif, de 2 à 24 caractères. Il s'affiche sur votre carte à la place
          de «&nbsp;Soutien MILES&nbsp;». Laissez le champ vide pour le retirer. Votre adresse
          e-mail n'apparaît jamais sur la carte.
        </p>
        <label className="mp-field" htmlFor={inputId}>
          <span>Prénom ou pseudonyme (facultatif)</span>
          <input
            id={inputId}
            type="text"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={PSEUDO_MAX}
            placeholder="Camille"
            autoComplete="nickname"
            disabled={saving}
            data-autofocus
            aria-describedby={hintId}
          />
        </label>
        <p className="mp-field-hint" id={hintId}>
          2 à 24 caractères. Laissez vide pour afficher «&nbsp;Soutien MILES&nbsp;».
        </p>
        {error ? (
          <p className="mp-form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mp-modal-actions">
          <button type="submit" className="mp-btn mp-btn--primary" disabled={saving}>
            {saving ? <Loader2 size={15} className="mp-spin" aria-hidden="true" /> : null}
            Enregistrer
          </button>
          <button type="button" className="mp-btn mp-btn--ghost" onClick={onClose} disabled={saving}>
            Annuler
          </button>
        </div>
      </form>
    </PublicModal>
  );
}

/**
 * Carte personnelle de soutien MILES : troisième carte du récit, dans le même
 * langage graphique que les cartes des créateurs (SpotlightCard, verre sombre,
 * trame, bordure lumineuse bleu + violet). Toujours neutre : n'affiche jamais
 * le choix d'avis ni l'adresse e-mail.
 */
export function SupporterCard({
  card,
  variant = "full",
  showActions = variant === "full",
  onCardChange,
  className = "",
}: SupporterCardProps) {
  const view = buildSupporterCardView(card);
  const [pseudoOpen, setPseudoOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const gradientId = `miles-mono-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const style = {
    "--founder": view.variant.accent,
    "--founder-rgb": view.variant.accentRgb.join(", "),
    "--sc-angle": `${view.variant.angle}deg`,
    "--sc-blue-mix": `${view.variant.blueMix}%`,
    "--sc-halo-x": `${view.variant.haloX}%`,
    "--sc-halo-y": `${view.variant.haloY}%`,
  } as CSSProperties;

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    setError("");
    setFeedback("");
    try {
      const filename = await downloadSupporterCardPng(card);
      setFeedback(`Téléchargement lancé : ${filename}`);
    } catch (err) {
      setError(errorMessage(err, "Le téléchargement de la carte n'a pas abouti."));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className={`mp-supporter-wrap mp-supporter-wrap--${variant}${className ? ` ${className}` : ""}`}
      data-variant={view.variant.id}
    >
      <article className="mp-supporter-frame" aria-label={view.ariaLabel}>
        <SpotlightCard
          className="mp-founder mp-supporter"
          style={style}
          spotlightColor={view.variant.accent}
          intensity={0.26}
          spotlightSize={280}
          softness={0.72}
          borderGlow={0.85}
          proximity={110}
          smoothing={0.32}
          flare
          theme="dark"
        >
          <div className="mp-founder-top mp-supporter-top">
            <span className="mp-founder-serial">{view.serialLabel}</span>
            <span className="mp-founder-chip mp-supporter-chip">
              <i className="mp-founder-dot" aria-hidden="true" />
              {view.chip}
            </span>
          </div>
          <div className="mp-founder-main mp-supporter-main">
            <div className="mp-founder-monogram mp-supporter-monogram" aria-hidden="true">
              <svg viewBox="0 0 64 64" focusable="false">
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#8ec5ff" />
                    <stop offset="0.55" stopColor="#f4f2ec" />
                    <stop offset="1" stopColor="#c4b5fd" />
                  </linearGradient>
                </defs>
                <circle
                  cx="32"
                  cy="32"
                  r="25"
                  fill="none"
                  stroke={`url(#${gradientId})`}
                  strokeWidth="2.2"
                  opacity="0.85"
                />
                <path
                  d="M18 42V23l9 11 5-7 5 7 9-11v19"
                  fill="none"
                  stroke={`url(#${gradientId})`}
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div className="mp-founder-copy mp-supporter-copy">
              <p className="mp-founder-kicker">{view.kicker}</p>
              <h3>{view.title}</h3>
              <p>{view.description}</p>
            </div>
          </div>
          <div className="mp-founder-bottom mp-supporter-bottom">
            <ul className="mp-founder-tags mp-supporter-tags" aria-label="Repères de la carte">
              {view.tags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
            <span className="mp-founder-rule" aria-hidden="true" />
            <div className="mp-supporter-foot">
              <span className="mp-founder-sign">{view.signature}</span>
              <span className="mp-supporter-date">{view.dateLabel}</span>
            </div>
          </div>
        </SpotlightCard>
      </article>

      {showActions ? (
        <div className="mp-supporter-actions">
          <button
            type="button"
            className="mp-btn mp-btn--primary mp-supporter-action"
            onClick={() => void handleDownload()}
            disabled={downloading}
            aria-busy={downloading}
          >
            {downloading ? (
              <Loader2 size={16} className="mp-spin" aria-hidden="true" />
            ) : (
              <Download size={16} aria-hidden="true" />
            )}
            Télécharger ma carte (PNG)
          </button>
          <button
            type="button"
            className="mp-btn mp-btn--ghost mp-supporter-action"
            onClick={() => {
              setFeedback("");
              setError("");
              setPseudoOpen(true);
            }}
          >
            <PenLine size={16} aria-hidden="true" />
            Modifier mon pseudo
          </button>
        </div>
      ) : null}

      {feedback ? (
        <p className="mp-form-note" role="status" aria-live="polite">
          {feedback}
        </p>
      ) : null}
      {error ? (
        <p className="mp-form-error" role="alert">
          {error}
        </p>
      ) : null}

      {pseudoOpen ? (
        <PseudoModal
          initialPseudo={card.pseudo}
          onClose={() => setPseudoOpen(false)}
          onSaved={(next) => {
            onCardChange?.(next);
            setFeedback("Votre pseudo a été mis à jour sur la carte.");
          }}
        />
      ) : null}
    </div>
  );
}
