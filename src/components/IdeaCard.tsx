import { Heart, Loader2 } from "lucide-react";
import type { Idea } from "../lib/publicApi";
import {
  ideaAuthorLabel,
  ideaDateLabel,
  ideaResponseLabel,
  ideaStatusClass,
  ideaStatusLabel,
  ideaSupportLabel,
} from "../lib/ideas";
import { formatFrenchDate } from "../lib/supporterCard";

/**
 * Carte d'une idée publiée : titre, texte, auteur (pseudo ou « Visiteur
 * vérifié », jamais d'e-mail), date, statut coloré, bouton Soutenir/Retirer
 * et réponse officielle de Milescorp si elle existe.
 */
export function IdeaCard({
  idea,
  onSupport,
  busy = false,
}: {
  idea: Idea;
  onSupport: (idea: Idea) => void;
  busy?: boolean;
}) {
  const response = ideaResponseLabel(idea);
  const responseDate = idea.officialResponse?.at
    ? formatFrenchDate(idea.officialResponse.at)
    : "";
  const supportLabel = ideaSupportLabel(idea.supportCount, idea.supportedByMe);
  const titleId = `mp-idea-title-${idea.id}`;

  return (
    <article className="mp-idea-card" aria-labelledby={titleId}>
      <div className="mp-idea-head">
        <h4 id={titleId}>{idea.title}</h4>
        <span className={`mp-idea-status ${ideaStatusClass(idea.status)}`}>
          {ideaStatusLabel(idea.status)}
        </span>
      </div>
      <p className="mp-idea-body">{idea.body}</p>
      <div className="mp-idea-meta">
        <span className="mp-idea-author">{ideaAuthorLabel(idea)}</span>
        <span>{ideaDateLabel(idea)}</span>
        <button
          type="button"
          className={`mp-idea-support${idea.supportedByMe ? " is-supported" : ""}`}
          onClick={() => onSupport(idea)}
          disabled={busy}
          aria-pressed={idea.supportedByMe}
          aria-label={supportLabel}
        >
          {busy ? (
            <Loader2 size={14} className="mp-spin" aria-hidden="true" />
          ) : (
            <Heart
              size={14}
              aria-hidden="true"
              fill={idea.supportedByMe ? "currentColor" : "none"}
            />
          )}
          <span>{supportLabel}</span>
        </button>
      </div>
      {response ? (
        <div className="mp-idea-response">
          <strong>
            Réponse officielle · Milescorp{responseDate ? ` · ${responseDate}` : ""}
          </strong>
          <p>{response}</p>
        </div>
      ) : null}
    </article>
  );
}
