import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Copy, Link2, QrCode, RefreshCw, Share2, Sparkles, X } from "lucide-react";
import QRCode from "qrcode";
import { COMPETITION, SITE_URL } from "../content/presentation";
import {
  fetchContestVisits,
  fetchShares,
  getVisitorId,
  makeShareCode,
  sendShare,
} from "../lib/publicApi";
import { readOwnCode, rememberOwnCode } from "../lib/referral";

const SHARED_KEY = "miles.share.sent.v1";
const SHARE_MESSAGE =
  "Je te fais découvrir Miles Box : un prototype d'assistant IA local imaginé par deux développeurs, en lice au Concours Innovez de Science & Vie Junior. Dis-moi ce que tu en penses :";

function shareUrlFor(code: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : SITE_URL;
  return `${origin}/?ref=${code}`;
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

function readShared(): boolean {
  try {
    return window.localStorage.getItem(SHARED_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberShared(): void {
  try {
    window.localStorage.setItem(SHARED_KEY, "1");
  } catch {
    /* stockage refusé : le partage reste valable pour cette visite */
  }
}

interface QrMatrix {
  size: number;
  cells: boolean[];
}

/** Matrice du QR code calculée en JavaScript, sans canvas ni attente réseau. */
function buildQrMatrix(text: string): QrMatrix | null {
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
    const size = qr.modules.size;
    const cells: boolean[] = [];
    for (let index = 0; index < size * size; index += 1) {
      cells.push(Boolean(qr.modules.data[index]));
    }
    return { size, cells };
  } catch {
    return null;
  }
}

function QrSvg({ matrix }: { matrix: QrMatrix }) {
  const quiet = 2;
  const total = matrix.size + quiet * 2;
  const squares = [];
  for (let y = 0; y < matrix.size; y += 1) {
    for (let x = 0; x < matrix.size; x += 1) {
      if (matrix.cells[y * matrix.size + x]) {
        squares.push(<rect key={`${x}-${y}`} x={x + quiet} y={y + quiet} width="1" height="1" />);
      }
    }
  }
  return (
    <svg
      viewBox={`0 0 ${total} ${total}`}
      width={170}
      height={170}
      role="img"
      aria-label="QR code de la page Miles Box"
      shapeRendering="crispEdges"
    >
      <rect width={total} height={total} fill="#f5f3ee" />
      <g fill="#05070d">{squares}</g>
    </svg>
  );
}

/** Espace « faire connaître le projet » : message prêt, partage natif, lien, QR code et compteur public. */
export function ShareCard() {
  const reduceMotion = useReducedMotion();
  const [code] = useState(() => {
    const existing = readOwnCode();
    if (existing) return existing;
    const next = makeShareCode();
    rememberOwnCode(next);
    return next;
  });
  const [count, setCount] = useState<number | null>(null);
  const [countError, setCountError] = useState(false);
  const [shared, setShared] = useState<boolean>(() => readShared());
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<"message" | "link" | null>(null);
  const [error, setError] = useState("");
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [visits, setVisits] = useState<number | null>(null);

  const url = shareUrlFor(code);
  const fullMessage = `${SHARE_MESSAGE}\n${url}`;
  const qrMatrix = useMemo(() => (qrOpen ? buildQrMatrix(url) : null), [qrOpen, url]);

  const loadCount = useCallback(async () => {
    setCountError(false);
    try {
      const result = await fetchShares();
      setCount(Math.max(0, Number(result.count) || 0));
    } catch {
      setCountError(true);
    }
  }, []);

  const refreshVisits = useCallback(async () => {
    try {
      setVisits(await fetchContestVisits(code));
    } catch {
      /* compteur de visites discret : on n'affiche rien en cas d'échec */
    }
  }, [code]);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
    void loadCount();
    void refreshVisits();
  }, [loadCount, refreshVisits]);

  const registerShare = useCallback(async () => {
    if (shared) return;
    try {
      const result = await sendShare(getVisitorId());
      setCount(Math.max(0, Number(result.count) || 0));
      setShared(true);
      rememberShared();
      void refreshVisits();
    } catch {
      /* compteur indisponible : le partage reste possible */
    }
  }, [shared, refreshVisits]);

  async function handleCopy(kind: "message" | "link") {
    setError("");
    const ok = await copyText(kind === "message" ? fullMessage : url);
    if (!ok) {
      setError("Copie impossible sur ce navigateur. Sélectionnez le texte et copiez-le à la main.");
      return;
    }
    setCopied(kind);
    window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 2600);
    void registerShare();
  }

  async function handleNativeShare() {
    if (busy) return;
    if (typeof navigator.share !== "function") {
      void handleCopy("message");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await navigator.share({
        title: "Miles Box — un prototype d'assistant IA local",
        text: SHARE_MESSAGE,
        url,
      });
      void registerShare();
    } catch (exc) {
      if (!(exc instanceof DOMException && exc.name === "AbortError")) {
        setError("Le partage n'a pas abouti. Copiez le message ou le lien ci-dessous.");
      }
    } finally {
      setBusy(false);
    }
  }

  let countLabel = "Chargement du compteur…";
  if (countError && count === null) countLabel = "Compteur momentanément indisponible.";
  else if (count === 0) countLabel = "Soyez la première personne à partager la page.";
  else if (count === 1) countLabel = "1 personne a déjà partagé la page.";
  else if (count !== null && count > 1) countLabel = `${count} personnes ont déjà partagé la page.`;

  let visitsLabel = "";
  if (visits === 0) visitsLabel = "Aucune visite arrivée par votre lien pour l'instant.";
  else if (visits === 1) visitsLabel = "1 personne est arrivée par votre lien.";
  else if (visits !== null && visits > 1) visitsLabel = `${visits} personnes sont arrivées par votre lien.`;

  return (
    <section id="partage" className="mp-promo" aria-labelledby="mp-promo-title">
      <div className="mp-promo-copy">
        <p className="mp-eyebrow mp-eyebrow--acid">
          <Sparkles size={14} aria-hidden="true" />
          Le défi · {COMPETITION.name}
        </p>
        <h3 id="mp-promo-title">Faites passer le mot.</h3>
        <p className="mp-promo-lead">
          Le plus beau soutien pour le {COMPETITION.name}, c'est d'en parler. Montrez la page à{" "}
          <strong>3 personnes</strong> autour de vous : un ami, un voisin, un prof curieux.
        </p>

        <div className="mp-promo-message">
          <span className="mp-field-label">Votre message prêt à envoyer</span>
          <p id="mp-share-message">
            {SHARE_MESSAGE} <span className="mp-promo-url">{url}</span>
          </p>
        </div>

        <div className="mp-promo-actions">
          {canNativeShare ? (
            <button
              type="button"
              id="mp-share-native"
              className="mp-button mp-button--acid"
              onClick={() => void handleNativeShare()}
              disabled={busy}
            >
              <Share2 size={16} aria-hidden="true" />
              Partager autour de moi
            </button>
          ) : null}
          <button
            type="button"
            id="mp-share-copy-message"
            className={canNativeShare ? "mp-button mp-button--ghost" : "mp-button mp-button--acid"}
            onClick={() => void handleCopy("message")}
          >
            {copied === "message" ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Copy size={16} aria-hidden="true" />
            )}
            {copied === "message" ? "Message copié" : "Copier le message"}
          </button>
          <button
            type="button"
            id="mp-share-copy-link"
            className="mp-button mp-button--ghost"
            onClick={() => void handleCopy("link")}
          >
            {copied === "link" ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Link2 size={16} aria-hidden="true" />
            )}
            {copied === "link" ? "Lien copié" : "Copier le lien"}
          </button>
          <button
            type="button"
            id="mp-share-qr-btn"
            className="mp-button mp-button--ghost"
            aria-expanded={qrOpen}
            aria-controls="mp-share-qr"
            onClick={() => setQrOpen((value) => !value)}
          >
            {qrOpen ? (
              <X size={16} aria-hidden="true" />
            ) : (
              <QrCode size={16} aria-hidden="true" />
            )}
            {qrOpen ? "Masquer le QR code" : "QR code"}
          </button>
        </div>

        {error ? (
          <p className="mp-form-error" role="alert">
            {error}
          </p>
        ) : null}

        <AnimatePresence initial={false}>
          {qrOpen ? (
            <motion.div
              id="mp-share-qr"
              className="mp-qr-panel"
              initial={reduceMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            >
              {qrMatrix ? (
                <div className="mp-qr-body">
                  <QrSvg matrix={qrMatrix} />
                  <div>
                    <strong>Scannez pour ouvrir la page</strong>
                    <p>
                      Sur téléphone : ouvrez l'appareil photo et visez le code. Le lien contient
                      votre code de soutien.
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mp-form-error" role="alert">
                  Le QR code n'a pas pu être créé. Copiez le lien ci-dessus.
                </p>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <aside className="mp-promo-counter" aria-label="Compteur de partages">
        <p className="mp-mono">Le compteur</p>
        <div className="mp-promo-number" role="status" aria-live="polite" id="mp-share-count">
          {count === null ? (countError ? "—" : "…") : count}
        </div>
        <p className="mp-promo-count-label">{countLabel}</p>
        {shared ? (
          <span className="mp-promo-chip mp-promo-chip--ok">
            <Check size={13} aria-hidden="true" />
            Votre partage est compté. Merci !
          </span>
        ) : (
          <span className="mp-promo-chip">Le défi : 3 personnes chacun</span>
        )}
        {visitsLabel ? <p className="mp-promo-visits">{visitsLabel}</p> : null}
        {countError && count === null ? (
          <button type="button" className="mp-link-btn" onClick={() => void loadCount()}>
            <RefreshCw size={13} aria-hidden="true" />
            Réessayer
          </button>
        ) : null}
        <p className="mp-promo-foot">
          Un partage compté par personne, sans compte. Le compteur est public.
        </p>
      </aside>
    </section>
  );
}
