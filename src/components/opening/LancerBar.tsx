import { useState } from "react";

/**
 * Bouton LANCER (phase B) : un vrai bouton, centré, sombre avec un fin
 * liseré bleu électrique lumineux (renforcé au survol, contour clair au
 * focus clavier). Au clic, deux anneaux bleus se dilatent depuis le bouton
 * (retour visuel immédiat) avant que les volets de sortie ne s'ouvrent sur
 * la présentation.
 */
export function LancerBar({
  leaving,
  onLaunch,
}: {
  /** Transition de sortie en cours : plus de nouvelle activation. */
  leaving: boolean;
  onLaunch: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  const release = () => setPressed(false);

  return (
    <button
      type="button"
      className="mv-lancer"
      aria-label="Lancer l'expérience MILES"
      aria-disabled={leaving ? true : undefined}
      data-pressed={pressed && !leaving ? "true" : undefined}
      onClick={onLaunch}
      onPointerDown={() => setPressed(true)}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") setPressed(true);
      }}
      onKeyUp={release}
      onBlur={release}
    >
      <span className="mv-lancer-ring" aria-hidden="true" />
      <span className="mv-lancer-ring mv-lancer-ring--2" aria-hidden="true" />
      <span className="mv-lancer-label">LANCER</span>
    </button>
  );
}
