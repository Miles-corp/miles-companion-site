import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Loader2, RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { fetchVotes, sendVote } from "../lib/publicApi";
import type { VoteChoice, VoteCounts } from "../lib/publicApi";

type LoadState = "loading" | "ready" | "error";

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Vote public de la page Miles Box : un seul vote par navigateur (cookie
 * signé remis par le serveur), modifiable ou retirable. Les totaux sont les
 * vrais votes enregistrés par l'API du site (zéro tant que personne n'a voté).
 */
export function LikeCard() {
  const reduceMotion = useReducedMotion();
  const [counts, setCounts] = useState<VoteCounts | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [pending, setPending] = useState<VoteChoice | "none" | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setState("loading");
    setNotice("");
    try {
      setCounts(await fetchVotes());
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function vote(choice: VoteChoice | "none") {
    if (pending || state !== "ready") return;
    setPending(choice);
    setNotice("");
    try {
      const next = await sendVote(choice);
      setCounts(next);
      setNotice(
        choice === "none"
          ? "Votre vote a été retiré."
          : choice === "up"
            ? "Merci, votre vote est enregistré."
            : "Merci, votre avis est enregistré.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Votre vote n'a pas pu être enregistré. Réessayez dans un instant.",
      );
    } finally {
      setPending(null);
    }
  }

  const ready = state === "ready";
  const up = counts?.up ?? 0;
  const down = counts?.down ?? 0;
  const total = counts?.total ?? up + down;
  const myVote = counts?.myVote ?? null;
  const upBusy = pending === "up" || (pending === "none" && myVote === "up");
  const downBusy = pending === "down" || (pending === "none" && myVote === "down");

  let summary = "Chargement des votes…";
  if (state === "error") summary = "Les votes ne sont pas joignables pour le moment.";
  if (ready && total === 0) summary = "Aucun vote pour l'instant. Soyez la première personne à voter.";
  if (ready && total > 0) {
    summary = `${plural(up, "personne aime", "personnes aiment")} · ${plural(down, "personne n'aime pas", "personnes n'aiment pas")}`;
  }

  return (
    <div className="mp-like">
      <div className="mp-like-actions">
        <motion.button
          type="button"
          id="mp-vote-up"
          className={`mp-like-btn mp-like-btn--up${myVote === "up" ? " is-picked" : ""}`}
          onClick={() => void vote(myVote === "up" ? "none" : "up")}
          disabled={!ready || pending !== null}
          aria-pressed={myVote === "up"}
          title={myVote === "up" ? "Retirer mon vote" : "Voter J'aime"}
          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        >
          <span className="mp-like-icon">
            {upBusy ? (
              <Loader2 size={20} className="mp-spin" aria-hidden="true" />
            ) : (
              <ThumbsUp size={20} aria-hidden="true" />
            )}
          </span>
          <span className="mp-like-label">J'aime</span>
          <strong className="mp-like-count" id="mp-vote-up-count">
            {ready ? up : "—"}
          </strong>
        </motion.button>

        <motion.button
          type="button"
          id="mp-vote-down"
          className={`mp-like-btn mp-like-btn--down${myVote === "down" ? " is-picked" : ""}`}
          onClick={() => void vote(myVote === "down" ? "none" : "down")}
          disabled={!ready || pending !== null}
          aria-pressed={myVote === "down"}
          title={myVote === "down" ? "Retirer mon vote" : "Voter J'aime pas"}
          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        >
          <span className="mp-like-icon">
            {downBusy ? (
              <Loader2 size={20} className="mp-spin" aria-hidden="true" />
            ) : (
              <ThumbsDown size={20} aria-hidden="true" />
            )}
          </span>
          <span className="mp-like-label">J'aime pas</span>
          <strong className="mp-like-count" id="mp-vote-down-count">
            {ready ? down : "—"}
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
      {myVote ? (
        <p className="mp-like-foot">
          Votre vote est enregistré. Cliquez à nouveau sur le même pouce pour le retirer, ou sur
          l'autre pour changer d'avis.
        </p>
      ) : null}
      {state === "error" ? (
        <button type="button" className="mp-link-btn" onClick={() => void load()}>
          <RefreshCw size={13} aria-hidden="true" />
          Réessayer
        </button>
      ) : null}
    </div>
  );
}
