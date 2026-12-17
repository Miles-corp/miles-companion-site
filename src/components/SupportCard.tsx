import { ExternalLink, HeartHandshake, Share2, Trophy } from "lucide-react";
import { COMPETITION } from "../content/presentation";

/** Carte « Nous soutenir » : le concours et le lien officiel, sans jargon. */
export function SupportCard() {
  return (
    <section id="soutenir" className="mp-support" aria-labelledby="mp-support-title">
      <div className="mp-card-head">
        <p className="mp-eyebrow mp-eyebrow--acid">
          <Trophy size={14} aria-hidden="true" />
          {COMPETITION.name} · {COMPETITION.organizer}
        </p>
        <h3 id="mp-support-title">
          Deux développeurs,
          <br />
          un concours.
        </h3>
        <p>
          Miles Box est imaginé par deux développeurs et inscrit au {COMPETITION.name} de{" "}
          {COMPETITION.organizer}. {COMPETITION.juryNote} Pour nous soutenir, le plus simple est
          de faire découvrir le projet autour de vous.
        </p>
      </div>

      <div className="mp-support-actions">
        <a className="mp-button mp-button--acid" href="#partage">
          <Share2 size={16} aria-hidden="true" />
          Faire connaître le projet
        </a>
        <a
          className="mp-button mp-button--ghost"
          href={COMPETITION.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Page du concours
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      </div>

      <p className="mp-support-foot">
        <HeartHandshake size={14} aria-hidden="true" />
        Merci pour votre soutien. Projet indépendant, non affilié à {COMPETITION.organizer}.
      </p>
    </section>
  );
}
