import { useCallback, useEffect, useRef, useState } from "react";
import { SupporterCard } from "./SupporterCard";
import { FOUNDERS } from "../content/founders";
import { fetchVotes } from "../lib/publicApi";
import type { SupporterCardData, VoteCounts } from "../lib/publicApi";
import { onIdentity, onRecoverRequest, onVotes } from "../lib/publicEvents";

/**
 * Transition de la troisième carte : les deux cartes créateurs (Stan en bleu,
 * Adam en violet) laissent apparaître la carte du visiteur. Carte réelle si
 * l'identité est vérifiée, sinon encart honnête sans faux numéro.
 */
export function ThirdCardReveal() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(false);
  const [verified, setVerified] = useState(false);
  const [card, setCard] = useState<SupporterCardData | null>(null);

  const apply = useCallback((next: VoteCounts) => {
    setVerified(Boolean(next.verified));
    setCard(next.card ?? null);
  }, []);

  // La carte est alimentée par l'API (identité déjà vérifiée sur cet appareil)
  // et par les événements émis par le panneau de soutien / la récupération de
  // carte, y compris quand aucun panneau n'est monté sur la page (accueil).
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void fetchVotes()
        .then((next) => {
          if (!cancelled) apply(next);
        })
        .catch(() => {
          /* le placeholder honnête reste affiché si l'API est indisponible */
        });
    };
    refresh();
    const offVotes = onVotes((next) => {
      if (next && typeof next.verified === "boolean") apply(next);
    });
    const offIdentity = onIdentity(() => refresh());
    const offRecover = onRecoverRequest(() => refresh());
    return () => {
      cancelled = true;
      offVotes();
      offIdentity();
      offRecover();
    };
  }, [apply]);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return undefined;
    const reduce =
      document.documentElement.dataset.motion === "reduce" ||
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (reduce || typeof IntersectionObserver === "undefined") {
      setRevealed(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -6% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const hasCard = verified && card !== null;

  return (
    <div
      ref={rootRef}
      className={`mp-trio${revealed ? " is-revealed" : ""}`}
      aria-label="Deux cartes créateurs, puis la carte de soutien du visiteur"
      role="group"
    >
      {FOUNDERS.map((founder) => (
        <article
          key={founder.id}
          className={`mp-trio-card mp-trio-card--${founder.accent}`}
          aria-label={`Carte créateur ${founder.name} : ${founder.role}`}
        >
          <span className="mp-trio-mono" aria-hidden="true">
            {founder.initial}
          </span>
          <span className="mp-trio-tag">Carte créateur · {founder.cardNumber}</span>
          <strong>{founder.name}</strong>
          <span className="mp-trio-role">{founder.role}</span>
        </article>
      ))}

      <span className="mp-trio-beam" aria-hidden="true" />

      <div className={`mp-trio-third${hasCard ? " mp-trio-third--real" : ""}`}>
        {hasCard && card ? (
          <SupporterCard card={card} variant="compact" showActions={false} />
        ) : (
          <div className="mp-supporter-placeholder">
            <div className="mp-supporter-placeholder-top">
              <span className="mp-supporter-placeholder-mono" aria-hidden="true">
                <svg viewBox="0 0 64 64" focusable="false">
                  <circle cx="32" cy="32" r="25" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.8" />
                  <path
                    d="M18 42V23l9 11 5-7 5 7 9-11v19"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span className="mp-trio-tag">Carte de soutien · à vous</span>
            </div>
            <strong>Votre voix</strong>
            <p>
              {verified
                ? "Votre adresse est vérifiée : choisissez un avis ci-dessous pour recevoir votre carte personnelle numérotée."
                : "Aucun numéro n'est attribué avant confirmation. Exprimez un avis vérifié ci-dessous : votre carte personnelle apparaîtra ici."}
            </p>
            <a className="mp-btn mp-btn--ghost mp-trio-cta" href="#soutenir-miles">
              Découvrir ma carte de soutien
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
