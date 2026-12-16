import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
  Share2,
  Trophy,
} from "lucide-react";
import { CONTEST, SITE_URL } from "../content/presentation";
import {
  fetchContestVisits,
  getVisitorId,
  makeShareCode,
  registerReferralVisit,
  SHARE_CODE_RE,
  submitNetlifyForm,
} from "../lib/publicApi";

const ENTRY_KEY = "miles.contest.entry.v1";
const REF_SENT_KEY = "miles.ref.sent.v1";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface Entry {
  name: string;
  code: string;
}

function readEntry(): Entry | null {
  try {
    const raw = window.localStorage.getItem(ENTRY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Entry>;
    if (
      typeof parsed.name === "string" &&
      parsed.name.trim().length >= 2 &&
      typeof parsed.code === "string" &&
      SHARE_CODE_RE.test(parsed.code)
    ) {
      return { name: parsed.name.trim(), code: parsed.code };
    }
  } catch {
    /* stockage refusé ou contenu illisible */
  }
  return null;
}

function rememberEntry(entry: Entry): void {
  try {
    window.localStorage.setItem(ENTRY_KEY, JSON.stringify(entry));
  } catch {
    /* stockage refusé : la participation reste valable pour cette visite */
  }
}

function isContestOpen(): boolean {
  return CONTEST.enabled && Date.now() <= new Date(CONTEST.endIso).getTime();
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

export function ShareContest() {
  const [entry, setEntry] = useState<Entry | null>(() => readEntry());
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [visits, setVisits] = useState<number | null>(null);
  const [visitsError, setVisitsError] = useState(false);
  const [visitsBusy, setVisitsBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const open = isContestOpen();

  useEffect(() => {
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function",
    );
  }, []);

  // Une visite arrivée par un lien de partage est comptée une fois pour ce
  // navigateur, puis le paramètre `ref` est retiré de l'adresse.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("ref");
    if (!raw) return;
    const code = raw.trim().toUpperCase();
    if (!SHARE_CODE_RE.test(code)) return;
    const own = readEntry()?.code;
    if (own === code) return;

    const visitor = getVisitorId();
    const sentKey = `${code}:${visitor}`;
    try {
      if (window.localStorage.getItem(REF_SENT_KEY) === sentKey) return;
    } catch {
      /* stockage refusé : le serveur dédoublonne par visiteur */
    }

    let cancelled = false;
    void registerReferralVisit(code, visitor)
      .then(() => {
        try {
          window.localStorage.setItem(REF_SENT_KEY, sentKey);
        } catch {
          /* rien à mémoriser */
        }
        if (cancelled) return;
        const url = new URL(window.location.href);
        url.searchParams.delete("ref");
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      })
      .catch(() => {
        /* compteur indisponible : la page reste utilisable */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshVisits = useCallback(async (code: string) => {
    setVisitsBusy(true);
    setVisitsError(false);
    try {
      const count = await fetchContestVisits(code);
      setVisits(count);
    } catch {
      setVisitsError(true);
    } finally {
      setVisitsBusy(false);
    }
  }, []);

  useEffect(() => {
    if (entry) void refreshVisits(entry.code);
  }, [entry, refreshVisits]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !open) return;
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    setError("");

    if (cleanName.length < 2) {
      setError("Indiquez votre prénom ou votre pseudo (2 caractères minimum).");
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setError("L'adresse e-mail ne semble pas valide.");
      return;
    }
    if (!consent) {
      setError("Cochez la case pour participer au tirage au sort.");
      return;
    }

    const code = makeShareCode();
    setBusy(true);
    try {
      await submitNetlifyForm("concours", {
        name: cleanName,
        email: cleanEmail,
        consent: "oui",
        code,
        "bot-field": "",
      });
      const next = { name: cleanName, code };
      rememberEntry(next);
      setEntry(next);
      setVisits(0);
      setVisitsError(false);
    } catch (exc) {
      setError(
        exc instanceof Error
          ? exc.message
          : "La participation n'a pas abouti. Réessayez dans un instant.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!entry) return;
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
    if (!entry || typeof navigator.share !== "function") return;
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

  const shareUrl = entry ? `${SITE_URL}/?ref=${entry.code}` : "";
  const shareMessage =
    "Je te fais découvrir Miles Box : un prototype d'assistant IA qui reste sur votre bureau. Photos réelles, sans cloud. Un boîtier est à gagner pour le lancement :";
  const fullShare = `${shareMessage} ${shareUrl}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(fullShare)}`;
  const xHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareMessage)}&url=${encodeURIComponent(shareUrl)}`;
  const linkedinHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
  const mailHref = `mailto:?subject=${encodeURIComponent("Je te fais découvrir Miles Box")}&body=${encodeURIComponent(`${shareMessage}\n\n${shareUrl}`)}`;

  return (
    <section id="concours" className="mp-share" aria-labelledby="mp-share-title">
      <div className="mp-share-head">
        <p className="mp-eyebrow mp-eyebrow--acid">
          <Trophy size={14} aria-hidden="true" />
          {CONTEST.name}
        </p>
        <h3 id="mp-share-title">Un boîtier à gagner, un lien à partager.</h3>
        <p>
          Le concours est ouvert du {CONTEST.startLabel} au {CONTEST.endLabel} ({CONTEST.timezone}).
          Inscrivez-vous pour tenter de gagner {CONTEST.prize}. Ensuite, partagez votre lien
          personnel : chaque nouvelle personne qui découvre le site grâce à vous nous aide
          vraiment.
        </p>
      </div>

      {entry ? (
        <div className="mp-share-kit">
          <div className="mp-share-ok">
            <CheckCircle2 size={18} aria-hidden="true" />
            <p>
              <strong>{entry.name}, vous êtes inscrit·e.</strong> Le tirage au sort aura lieu le{" "}
              {CONTEST.drawLabel}.
            </p>
          </div>

          <label className="mp-field-label" htmlFor="mp-share-url">
            Votre lien personnel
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
              <button type="button" className="mp-share-btn mp-share-btn--primary" onClick={() => void handleNativeShare()}>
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
            <a className="mp-share-btn" href={linkedinHref} target="_blank" rel="noopener noreferrer">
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
              onClick={() => void refreshVisits(entry.code)}
              disabled={visitsBusy}
            >
              <RefreshCw size={13} className={visitsBusy ? "mp-spin" : ""} aria-hidden="true" />
              Actualiser
            </button>
          </div>
        </div>
      ) : open ? (
        <form className="mp-form mp-contest-form" onSubmit={(event) => void submit(event)}>
          <div className="mp-form-row">
            <div className="mp-field">
              <label className="mp-field-label" htmlFor="mp-contest-name">
                Prénom ou pseudo
              </label>
              <input
                id="mp-contest-name"
                name="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="given-name"
                maxLength={60}
                required
                placeholder="Camille"
              />
            </div>
            <div className="mp-field">
              <label className="mp-field-label" htmlFor="mp-contest-email">
                E-mail
              </label>
              <input
                id="mp-contest-email"
                name="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                maxLength={160}
                required
                placeholder="camille@exemple.fr"
              />
            </div>
          </div>

          <input
            className="mp-hp"
            type="text"
            name="bot-field"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
          />

          <label className="mp-check">
            <input
              type="checkbox"
              name="consent"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              required
            />
            <span>
              J'accepte que mon nom et mon e-mail soient utilisés pour ce concours. Ils seront
              supprimés après le tirage.
            </span>
          </label>

          {error ? (
            <p className="mp-form-error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" className="mp-button mp-button--primary mp-submit" disabled={busy}>
            {busy ? (
              <Loader2 size={16} className="mp-spin" aria-hidden="true" />
            ) : (
              <Trophy size={16} aria-hidden="true" />
            )}
            {busy ? "Inscription…" : "Je participe et je reçois mon lien"}
          </button>
          <p className="mp-form-hint">
            Gratuit, sans obligation d'achat. Une participation par personne. Le partage n'est
            pas obligatoire pour participer.
          </p>
        </form>
      ) : (
        <div className="mp-share-closed">
          <p>
            <strong>Le concours est terminé.</strong> Merci à toutes les personnes qui ont
            participé et fait connaître Miles Box.
          </p>
        </div>
      )}

      <details className="mp-rules">
        <summary>Lire le règlement du concours</summary>
        <ul>
          {CONTEST.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
