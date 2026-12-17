import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Loader2, RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { fetchVotes, sendVote } from "../lib/publicApi";
import type { VoteChoice, VoteCounts } from "../lib/publicApi";

type LoadState = "loading" | "ready" | "error";

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

const DAY_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const DATE_TIME_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "long",
  timeStyle: "short",
});
const SHORT_DAY_FORMAT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });

/** Temps écoulé depuis un horodatage réel venu du serveur. */
function relativeTime(stamp: number, now: number): string {
  const diff = Math.max(0, now - stamp);
  if (diff < 45_000) return "à l'instant";
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(diff / 3_600_000);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(diff / 86_400_000);
  if (days === 1) return "hier";
  if (days < 7) return `il y a ${days} jours`;
  return `le ${SHORT_DAY_FORMAT.format(new Date(stamp))}`;
}

/**
 * Pouces en l'air / en bas : un seul vote par navigateur (cookie signé remis
 * par le serveur), modifiable ou retirable, compteurs et horodatages publics
 * calculés directement depuis la base du site (zéro tant que personne n'a voté).
 */
export function ReviewPulse() {
  const reduceMotion = useReducedMotion();
  const [counts, setCounts] = useState<VoteCounts | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [pending, setPending] = useState<VoteChoice | "none" | null>(null);
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setState("loading");
    setNotice("");
    try {
      const next = await fetchVotes();
      setCounts(next);
      setState("ready");
      setNow(Date.now());
    } catch {
      setState("error");
      setNotice("Les compteurs ne sont pas joignables pour le moment.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Rafraîchit « il y a X min » sans interroger le serveur en boucle.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function vote(choice: VoteChoice | "none") {
    if (pending || state !== "ready") return;
    setPending(choice);
    setNotice("");
    try {
      const next = await sendVote(choice);
      setCounts(next);
      setNow(Date.now());
      setNotice(
        choice === "none"
          ? "Votre vote a été retiré."
          : choice === "up"
            ? "Merci, votre pouce en l'air est enregistré."
            : "Merci, votre avis est enregistré.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Votre avis n'a pas pu être enregistré. Réessayez dans un instant.",
      );
    } finally {
      setPending(null);
    }
  }

  const up = counts?.up ?? 0;
  const down = counts?.down ?? 0;
  const total = counts?.total ?? up + down;
  const upPercent = total > 0 ? Math.round((up / total) * 100) : 0;
  const ready = state === "ready";
  const myVote = counts?.myVote ?? null;
  const recent = counts?.recent ?? [];
  const upBusy = pending === "up" || (pending === "none" && myVote === "up");
  const downBusy = pending === "down" || (pending === "none" && myVote === "down");

  let summary = "Chargement des votes…";
  if (state === "error") summary = "Compteurs indisponibles pour le moment.";
  if (ready && total === 0) summary = "Aucun vote pour l'instant. Soyez la première personne à voter.";
  if (ready && total > 0) {
    summary = `${plural(up, "personne aime", "personnes aiment")} · ${plural(down, "personne n'aime pas", "personnes n'aiment pas")}`;
  }

  const firstVoteLabel =
    counts?.firstVoteAt != null ? DAY_FORMAT.format(new Date(counts.firstVoteAt)) : "—";
  const lastVoteLabel =
    counts?.lastVoteAt != null ? relativeTime(counts.lastVoteAt, now) : "—";

  return (
    <section className="mp-vote" aria-labelledby="mp-vote-title">
      <div className="mp-vote-head">
        <p className="mp-eyebrow">Votre avis</p>
        <h3 id="mp-vote-title">Ça vous a plu ?</h3>
        <p>
          Un clic suffit, sans compte. Un seul vote par navigateur : choisissez l'autre pouce pour
          changer d'avis, ou cliquez à nouveau sur le même pour retirer votre vote.
        </p>
      </div>

      <div className="mp-vote-main">
        <div className="mp-vote-buttons">
          <motion.button
            type="button"
            id="mp-vote-up"
            className={`mp-vote-btn mp-vote-btn--up ${myVote === "up" ? "is-picked" : ""}`}
            onClick={() => void vote(myVote === "up" ? "none" : "up")}
            disabled={!ready || pending !== null}
            aria-pressed={myVote === "up"}
            title={myVote === "up" ? "Retirer mon vote" : "Voter J'aime"}
            whileTap={reduceMotion ? undefined : { scale: 0.96 }}
          >
            <span className="mp-vote-icon">
              {upBusy ? (
                <Loader2 size={26} className="mp-spin" aria-hidden="true" />
              ) : (
                <ThumbsUp size={26} aria-hidden="true" />
              )}
            </span>
            <span className="mp-vote-label">J'aime</span>
            <motion.strong
              key={ready ? up : "up-loading"}
              className="mp-vote-count"
              initial={reduceMotion ? false : { y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
            >
              {ready ? up : "—"}
            </motion.strong>
          </motion.button>

          <motion.button
            type="button"
            id="mp-vote-down"
            className={`mp-vote-btn mp-vote-btn--down ${myVote === "down" ? "is-picked" : ""}`}
            onClick={() => void vote(myVote === "down" ? "none" : "down")}
            disabled={!ready || pending !== null}
            aria-pressed={myVote === "down"}
            title={myVote === "down" ? "Retirer mon vote" : "Voter J'aime pas"}
            whileTap={reduceMotion ? undefined : { scale: 0.96 }}
          >
            <span className="mp-vote-icon">
              {downBusy ? (
                <Loader2 size={26} className="mp-spin" aria-hidden="true" />
              ) : (
                <ThumbsDown size={26} aria-hidden="true" />
              )}
            </span>
            <span className="mp-vote-label">J'aime pas</span>
            <motion.strong
              key={ready ? down : "down-loading"}
              className="mp-vote-count"
              initial={reduceMotion ? false : { y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
            >
              {ready ? down : "—"}
            </motion.strong>
          </motion.button>
        </div>

        <div className="mp-vote-summary">
          <div className="mp-vote-bar-row">
            <div className="mp-vote-bar" aria-hidden="true">
              <motion.span
                initial={false}
                animate={{ width: `${ready ? upPercent : 0}%` }}
                transition={{ duration: reduceMotion ? 0 : 0.6, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
            <span className="mp-vote-percent" aria-hidden="true">
              {ready && total > 0 ? `${upPercent} %` : "—"}
            </span>
          </div>
          <p role="status" aria-live="polite">
            {summary}
          </p>
          {notice ? <p className="mp-vote-notice">{notice}</p> : null}

          {ready && total > 0 ? (
            <dl className="mp-vote-facts" id="mp-vote-facts" aria-label="Compteurs enregistrés">
              <div>
                <dt>Votes exprimés</dt>
                <dd>{total}</dd>
              </div>
              <div>
                <dt>Votes ouverts depuis le</dt>
                <dd>{firstVoteLabel}</dd>
              </div>
              <div>
                <dt>Dernier vote</dt>
                <dd>{lastVoteLabel}</dd>
              </div>
            </dl>
          ) : null}

          {ready && recent.length > 0 ? (
            <div className="mp-vote-recent" aria-label="Derniers votes enregistrés">
              <span className="mp-mono">Derniers votes</span>
              <ul>
                {recent.slice(0, 3).map((item, index) => (
                  <li
                    key={`${item.stamp}-${index}`}
                    className={`mp-vote-recent-item mp-vote-recent-item--${item.choice}`}
                  >
                    {item.choice === "up" ? (
                      <ThumbsUp size={12} aria-hidden="true" />
                    ) : (
                      <ThumbsDown size={12} aria-hidden="true" />
                    )}
                    <span>{item.choice === "up" ? "J'aime" : "J'aime pas"}</span>
                    <small>{relativeTime(item.stamp, now)}</small>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {state === "error" ? (
            <button type="button" className="mp-link-btn" onClick={() => void load()}>
              <RefreshCw size={13} aria-hidden="true" />
              Réessayer
            </button>
          ) : null}

          {ready && myVote ? (
            <p className="mp-vote-foot">
              Votre vote est enregistré
              {counts?.myStamp != null
                ? ` le ${DATE_TIME_FORMAT.format(new Date(counts.myStamp))}`
                : ""}
              . Cliquez sur l'autre pouce pour changer d'avis, ou à nouveau sur celui-ci pour le
              retirer.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
