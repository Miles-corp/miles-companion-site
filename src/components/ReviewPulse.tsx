import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Loader2, RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { fetchVotes, getVisitorId, sendVote } from "../lib/publicApi";
import type { VoteChoice, VoteCounts } from "../lib/publicApi";

type LoadState = "loading" | "ready" | "error";

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function ReviewPulse() {
  const reduceMotion = useReducedMotion();
  const [visitor] = useState(() => getVisitorId());
  const [counts, setCounts] = useState<VoteCounts | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [pending, setPending] = useState<VoteChoice | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setState("loading");
    setNotice("");
    try {
      const next = await fetchVotes(visitor);
      setCounts(next);
      setState("ready");
    } catch {
      setState("error");
      setNotice("Les compteurs ne sont pas joignables pour le moment.");
    }
  }, [visitor]);

  useEffect(() => {
    void load();
  }, [load]);

  async function vote(choice: VoteChoice) {
    if (pending || state !== "ready") return;
    setPending(choice);
    setNotice("");
    try {
      const next = await sendVote(visitor, choice);
      setCounts(next);
      setNotice(
        choice === "up"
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
  const total = up + down;
  const upPercent = total > 0 ? Math.round((up / total) * 100) : 0;
  const ready = state === "ready";
  const myVote = counts?.myVote ?? null;

  let summary = "Chargement des avis…";
  if (state === "error") summary = "Compteurs indisponibles pour le moment.";
  if (ready && total === 0) summary = "Aucun avis pour l'instant. Soyez la première personne à voter.";
  if (ready && total > 0) {
    summary = `${plural(up, "personne aime", "personnes aiment")} · ${plural(down, "personne n'aime pas", "personnes n'aiment pas")}`;
  }

  return (
    <section className="mp-vote" aria-labelledby="mp-vote-title">
      <div className="mp-vote-head">
        <p className="mp-eyebrow mp-eyebrow--acid">Votre avis</p>
        <h3 id="mp-vote-title">Ça vous a plu ?</h3>
        <p>Un clic suffit, sans compte. Les compteurs sont publics.</p>
      </div>

      <div className="mp-vote-main">
        <div className="mp-vote-buttons">
          <button
            type="button"
            className={`mp-vote-btn ${myVote === "up" ? "is-picked" : ""}`}
            onClick={() => void vote("up")}
            disabled={!ready || pending !== null}
            aria-pressed={myVote === "up"}
            aria-label={`J'aime ce site. ${up} avis favorable${up !== 1 ? "s" : ""}.`}
          >
            <span className="mp-vote-icon">
              {pending === "up" ? (
                <Loader2 size={20} className="mp-spin" aria-hidden="true" />
              ) : (
                <ThumbsUp size={20} aria-hidden="true" />
              )}
            </span>
            <span className="mp-vote-label">J'aime</span>
            <strong className="mp-vote-count">{ready ? up : "—"}</strong>
          </button>

          <button
            type="button"
            className={`mp-vote-btn mp-vote-btn--down ${myVote === "down" ? "is-picked" : ""}`}
            onClick={() => void vote("down")}
            disabled={!ready || pending !== null}
            aria-pressed={myVote === "down"}
            aria-label={`Je n'aime pas ce site. ${down} avis défavorable${down !== 1 ? "s" : ""}.`}
          >
            <span className="mp-vote-icon">
              {pending === "down" ? (
                <Loader2 size={20} className="mp-spin" aria-hidden="true" />
              ) : (
                <ThumbsDown size={20} aria-hidden="true" />
              )}
            </span>
            <span className="mp-vote-label">J'aime pas</span>
            <strong className="mp-vote-count">{ready ? down : "—"}</strong>
          </button>
        </div>

        <div className="mp-vote-summary">
          <div className="mp-vote-bar" aria-hidden="true">
            <motion.span
              initial={false}
              animate={{ width: `${ready ? upPercent : 0}%` }}
              transition={{ duration: reduceMotion ? 0 : 0.5, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
          <p role="status" aria-live="polite">{summary}</p>
          {notice ? <p className="mp-vote-notice">{notice}</p> : null}
          {state === "error" ? (
            <button type="button" className="mp-link-btn" onClick={() => void load()}>
              <RefreshCw size={13} aria-hidden="true" />
              Réessayer
            </button>
          ) : null}
          {ready && myVote ? (
            <p className="mp-vote-foot">
              Votre vote est pris en compte. Vous pouvez le changer en cliquant sur l'autre pouce.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
