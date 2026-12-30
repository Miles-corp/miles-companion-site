import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BadgeCheck, ShieldCheck, ThumbsUp } from "lucide-react";
import { fetchVotes } from "../lib/publicApi";
import type { VoteCounts } from "../lib/publicApi";
import { onIdentity, onRecoverRequest, onVotes } from "../lib/publicEvents";

/**
 * Bandeau d'appel à l'action vers la page dédiée /carte.
 *
 * Psychologie éthique :
 * - preuve sociale uniquement RÉELLE (compteurs d'avis vérifiés de l'API,
 *   jamais de chiffre inventé ni de faux témoignage) ;
 * - réciprocité : la carte numérotée téléchargeable est annoncée comme un
 *   cadeau immédiat, sans engagement ;
 * - autonomie : aucun compte, avis modifiable ou retirable à tout moment,
 *   positif comme négatif ;
 * - identité / appropriation : si une carte existe déjà sur cet appareil,
 *   le bouton devient « Voir ma carte ».
 */
export function SupportCta({ variant = "support" }: { variant?: "home" | "support" }) {
  const [counts, setCounts] = useState<VoteCounts | null>(null);

  const load = useCallback(async () => {
    try {
      setCounts(await fetchVotes());
    } catch {
      /* le bandeau reste utilisable même si l'API est indisponible */
    }
  }, []);

  useEffect(() => {
    void load();
    const offVotes = onVotes((next) => setCounts(next));
    const offIdentity = onIdentity(() => void load());
    const offRecover = onRecoverRequest(() => void load());
    return () => {
      offVotes();
      offIdentity();
      offRecover();
    };
  }, [load]);

  const total = counts?.total ?? 0;
  const up = counts?.up ?? 0;
  const down = counts?.down ?? 0;
  const hasCard = Boolean(counts?.card);
  const verified = Boolean(counts?.verified);

  let proof = "Un avis vérifié par e-mail, compté une seule fois — positif ou négatif.";
  if (total > 0) {
    proof = `Déjà ${total} avis vérifié${total > 1 ? "s" : ""} — ${up} « J'aime », ${down} « J'aime pas ».`;
  } else if (counts) {
    proof = "Aucun avis vérifié pour l'instant : votre voix peut être la première.";
  }

  const primaryTo = hasCard ? "/carte" : "/carte#avis";
  const primaryLabel = hasCard ? "Voir ma carte de soutien" : "Obtenir ma carte de soutien";
  const secondaryLabel = verified ? "Modifier ou retirer mon avis" : "Donner mon avis vérifié";

  return (
    <section
      className={`mp-support-cta mp-support-cta--${variant}`}
      aria-label="Carte de soutien MILES"
    >
      <div className="mp-support-cta-copy">
        <p className="mp-eyebrow">
          <BadgeCheck size={14} aria-hidden="true" /> Carte de soutien
        </p>
        <h3 className="mp-support-cta-title">
          Votre voix compte. <span>Votre carte reste.</span>
        </h3>
        <p className="mp-support-cta-lead">
          Donnez un avis vérifié sur MILES et recevez gratuitement votre carte personnelle
          numérotée, à télécharger en PNG et à retrouver sur n'importe quel appareil. Sans compte,
          sans mot de passe, sans engagement.
        </p>
        <ul className="mp-support-cta-points">
          <li>
            <ShieldCheck size={14} aria-hidden="true" /> E-mail jamais affiché publiquement
          </li>
          <li>
            <ThumbsUp size={14} aria-hidden="true" /> J'aime ou J'aime pas : les deux comptent
          </li>
          <li>Modifiable ou retirable à tout moment</li>
        </ul>
      </div>
      <div className="mp-support-cta-action">
        <p className="mp-support-cta-proof" role="status" aria-live="polite">
          {proof}
        </p>
        <div className="mp-support-cta-buttons">
          <Link className="mp-button mp-button--primary" to={primaryTo}>
            {primaryLabel}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link className="mp-button mp-button--secondary" to="/carte#avis">
            {secondaryLabel}
          </Link>
        </div>
        <p className="mp-support-cta-note">
          Votre carte porte un numéro permanent. Elle garde la trace de votre soutien sans
          afficher votre choix d'avis ni votre adresse e-mail.
        </p>
      </div>
    </section>
  );
}
