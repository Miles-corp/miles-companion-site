import type { CSSProperties, ReactNode } from "react";
import SpotlightCard from "./fx/SpotlightCard/SpotlightCard";
import { FOUNDERS } from "../content/founders";
import type { Founder } from "../content/founders";

/**
 * Légende des cartes créateurs : un code couleur (bleu = Stan, violet = Adam)
 * repris dans les cartes et dans les explications qui les mentionnent.
 */
export function FounderLegend({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`mp-founder-legend${compact ? " mp-founder-legend--compact" : ""}`}
      role="list"
      aria-label="Légende des créateurs"
    >
      <span className="mp-founder-legend-title">Légende</span>
      {FOUNDERS.map((founder) => (
        <span className={`mp-founder-legend-item mp-founder-legend-item--${founder.accent}`} role="listitem" key={founder.id}>
          <i className="mp-founder-dot" aria-hidden="true" />
          <strong>{founder.name}</strong>
          <span>{founder.role}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * Carte créateur : monogramme, rôle, description et code couleur.
 * `variant="idea"` reprend l'idée portée par chaque fondateur,
 * `variant="role"` son rôle dans la construction de MILES.
 */
export function FounderCard({
  founder,
  variant = "role",
  index = 0,
}: {
  founder: Founder;
  variant?: "idea" | "role";
  index?: number;
}) {
  const title = variant === "idea" ? founder.ideaTitle : founder.name;
  const kicker =
    variant === "idea"
      ? founder.id === "stan"
        ? "Sur l'ordinateur"
        : "Dans une boîte"
      : founder.role;
  const description = variant === "idea" ? founder.ideaDescription : founder.roleDescription;
  const style = { "--i": index } as CSSProperties;
  const accent = founder.accent === "blue" ? "#5aa7ff" : "#a78bfa";

  return (
    <article className="mp-founder-article" data-founder={founder.id}>
      <div className={`mp-founder-electric mp-founder--${founder.accent}`}>
      <SpotlightCard
        className={`mp-founder mp-founder--${founder.accent}`}
        style={style}
        spotlightColor={accent}
        intensity={0.26}
        spotlightSize={280}
        softness={0.72}
        borderGlow={0.85}
        proximity={110}
        smoothing={0.32}
        flare
        theme="dark"
      >
        <div className="mp-founder-top">
          <span className="mp-founder-serial">Carte créateur · {founder.cardNumber}</span>
          <span className="mp-founder-chip">
            <i className="mp-founder-dot" aria-hidden="true" />
            {founder.name}
          </span>
        </div>
        <div className="mp-founder-main">
          <div className="mp-founder-monogram" aria-hidden="true">
            <span>{founder.initial}</span>
          </div>
          <div className="mp-founder-copy">
            <p className="mp-founder-kicker">
              {variant === "idea" ? `${founder.name} · ${kicker}` : kicker}
            </p>
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
        </div>
        <div className="mp-founder-bottom">
          <ul className="mp-founder-tags" aria-label={`Thèmes de ${founder.name}`}>
            {founder.tags.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
          <span className="mp-founder-rule" aria-hidden="true" />
          <span className="mp-founder-sign">{variant === "idea" ? founder.role : `MILES · ${founder.name}`}</span>
        </div>
      </SpotlightCard>
      </div>
    </article>
  );
}

/** Paire de cartes créateurs précédée de sa légende. */
export function FounderPair({ variant = "role" }: { variant?: "idea" | "role" }) {
  return (
    <div className="mp-founders">
      <FounderLegend />
      <div className="mp-founders-grid">
        {FOUNDERS.map((founder, index) => (
          <FounderCard key={founder.id} founder={founder} variant={variant} index={index} />
        ))}
      </div>
    </div>
  );
}

/**
 * Mention inline d'un créateur dans un texte : reprend la couleur de sa carte
 * pour que la légende permette immédiatement de savoir à qui ça correspond.
 */
export function FounderRef({ id, children }: { id: Founder["id"]; children: ReactNode }) {
  const founder = FOUNDERS.find((item) => item.id === id);
  const accent = founder?.accent ?? "blue";
  return (
    <span className={`mp-founder-ref mp-founder-ref--${accent}`}>
      <i className="mp-founder-dot" aria-hidden="true" />
      {children}
    </span>
  );
}
