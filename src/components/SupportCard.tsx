import { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HeartHandshake,
  Link2,
  Mail,
  MessageCircle,
  RefreshCw,
  Share2,
  Trophy,
} from "lucide-react";
import { COMPETITION, SITE_URL } from "../content/presentation";
import { fetchContestVisits, makeShareCode, SHARE_CODE_RE } from "../lib/publicApi";

/** Code de soutien anonyme, gardé dans le navigateur (aucun compte, aucun e-mail). */
const CODE_KEY = "miles.support.code.v1";

function readCode(): string | null {
  try {
    const raw = window.localStorage.getItem(CODE_KEY);
    return raw && SHARE_CODE_RE.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

function rememberCode(code: string): void {
  try {
    window.localStorage.setItem(CODE_KEY, code);
  } catch {
    /* stockage refusé : le lien reste valable pour cette visite */
  }
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function SupportCard() {
  const [code, setCode] = useState<string | null>(() => readCode());
  const [visits, setVisits] = useState<number | null>(null);
  const [visitsError, setVisitsError] = useState(false);
  const [visitsBusy, setVisitsBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function",
    );
  }, []);

  const refreshVisits = useCallback(async (value: string) => {
    setVisitsBusy(true);
    setVisitsError(false);
    try {
      setVisits(await fetchContestVisits(value));
    } catch {
      setVisitsError(true);
    } finally {
      setVisitsBusy(false);
    }
  }, []);

  useEffect(() => {
    if (code) void refreshVisits(code);
  }, [code, refreshVisits]);

  function startSupport() {
    const next = makeShareCode();
    rememberCode(next);
    setCode(next);
    setVisits(0);
    setVisitsError(false);
  }

  const origin = typeof window !== "undefined" ? window.location.origin : SITE_URL;
  const shareUrl = code ? `${origin}/?ref=${code}` : "";
  const shareMessage =
    "Je te fais découvrir Miles Box, un prototype d'assistant IA local porté par deux développeurs, inscrit au Concours Innovez de Science & Vie Junior :";
  const fullShare = `${shareMessage} ${shareUrl}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(fullShare)}`;
  const xHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareMessage)}&url=${encodeURIComponent(shareUrl)}`;
  const linkedinHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
  const mailHref = `mailto:?subject=${encodeURIComponent("Je te fais découvrir Miles Box")}&body=${encodeURIComponent(`${shareMessage}\n\n${shareUrl}`)}`;

  async function handleCopy() {
    if (!code) return;
    setCopyError(false);
    const ok = await copyText(shareUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } else {
      setCopied(false);
      setCopyError(true);
    }
  }

  async function handleNativeShare() {
    if (!code || typeof navigator.share !== "function") return;
    try {
      await navigator.share({
        title: "Miles Box — prototype d'assistant IA local",
        text: shareMessage,
        url: shareUrl,
      });
    } catch (exc) {
      if (!(exc instanceof DOMException && exc.name === "AbortError")) {
        setCopyError(true);
      }
    }
  }

  return (
    <section id="soutenir" className="mp-share" aria-labelledby="mp-share-title">
      <div className="mp-share-head">
        <p className="mp-eyebrow mp-eyebrow--acid">
          <Trophy size={14} aria-hidden="true" />
          {COMPETITION.name} · {COMPETITION.organizer}
        </p>
        <h3 id="mp-share-title">
          Deux développeurs,
          <br />
          un concours.
        </h3>
        <p>
          Miles Box est porté par deux développeurs, et nous avons inscrit le projet au{" "}
          {COMPETITION.name} de {COMPETITION.organizer}. Pour nous soutenir, le plus simple
          est de faire découvrir le prototype autour de vous.
        </p>
      </div>

      {code ? (
        <div className="mp-share-kit">
          <div className="mp-share-ok">
            <CheckCircle2 size={18} aria-hidden="true" />
            <p>
              <strong>Merci pour votre soutien.</strong> Partagez votre lien : chaque personne
              qui découvre le site par votre intermédiaire est comptée.
            </p>
          </div>

          <label className="mp-field-label" htmlFor="mp-share-url">
            Votre lien de soutien
          </label>
          <div className="mp-share-url">
            <Link2 size={16} aria-hidden="true" />
            <input
              id="mp-share-url"
              readOnly
              value={shareUrl}
              onFocus={(event) => event.target.select()}
              spellCheck={false}
            />
            <button type="button" className="mp-copy-btn" onClick={() => void handleCopy()}>
              {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied ? "Copié" : "Copier"}
            </button>
          </div>
          {copyError ? (
            <p className="mp-form-error" role="alert">
              Copie impossible sur ce navigateur. Sélectionnez le lien et copiez-le à la main.
            </p>
          ) : null}

          <div className="mp-share-actions">
            {canNativeShare ? (
              <button
                type="button"
                className="mp-share-btn mp-share-btn--primary"
                onClick={() => void handleNativeShare()}
              >
                <Share2 size={15} aria-hidden="true" />
                Partager
              </button>
            ) : null}
            <a className="mp-share-btn" href={whatsappHref} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={15} aria-hidden="true" />
              WhatsApp
              <ExternalLink size={12} aria-hidden="true" />
            </a>
            <a className="mp-share-btn" href={xHref} target="_blank" rel="noopener noreferrer">
              X
              <ExternalLink size={12} aria-hidden="true" />
            </a>
            <a
              className="mp-share-btn"
              href={linkedinHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              LinkedIn
              <ExternalLink size={12} aria-hidden="true" />
            </a>
            <a className="mp-share-btn" href={mailHref}>
              <Mail size={15} aria-hidden="true" />
              E-mail
            </a>
          </div>

          <div className="mp-share-visits" role="status" aria-live="polite">
            <span>
              {visitsBusy
                ? "Vérification des visites…"
                : visitsError
                  ? "Compteur de visites momentanément indisponible."
                  : visits === null
                    ? "Visites par votre lien : —"
                    : visits === 0
                      ? "Aucune visite par votre lien pour l'instant."
                      : `${visits} ${visits > 1 ? "personnes sont arrivées" : "personne est arrivée"} par votre lien.`}
            </span>
            <button
              type="button"
              className="mp-link-btn"
              onClick={() => void refreshVisits(code)}
              disabled={visitsBusy}
            >
              <RefreshCw size={13} className={visitsBusy ? "mp-spin" : ""} aria-hidden="true" />
              Actualiser
            </button>
          </div>
        </div>
      ) : (
        <>
          <ol className="mp-support-steps">
            <li>
              <span className="mp-support-num" aria-hidden="true">
                01
              </span>
              <div>
                <strong>Créez votre lien</strong>
                <p>Un clic, sans compte ni e-mail. Le lien reste dans votre navigateur.</p>
              </div>
            </li>
            <li>
              <span className="mp-support-num" aria-hidden="true">
                02
              </span>
              <div>
                <strong>Partagez-le</strong>
                <p>WhatsApp, X, LinkedIn, e-mail ou copier-coller autour de vous.</p>
              </div>
            </li>
            <li>
              <span className="mp-support-num" aria-hidden="true">
                03
              </span>
              <div>
                <strong>Suivez les visites</strong>
                <p>Vous voyez combien de personnes sont arrivées par votre lien.</p>
              </div>
            </li>
          </ol>
          <div className="mp-support-invite">
            <button
              type="button"
              className="mp-button mp-button--primary mp-submit"
              onClick={startSupport}
            >
              <HeartHandshake size={16} aria-hidden="true" />
              Je nous soutiens
            </button>
            <p className="mp-form-hint">Aucune donnée personnelle demandée.</p>
          </div>
        </>
      )}

      <div className="mp-share-foot">
        <a
          className="mp-share-link"
          href={COMPETITION.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Page officielle du concours Innovez
          <ExternalLink size={12} aria-hidden="true" />
        </a>
        <span>Projet indépendant, non affilié à Science &amp; Vie Junior.</span>
      </div>
    </section>
  );
}
