import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { CONTROL_BOX_URL } from "../content/presentation";

/**
 * Bouton « Contrôler la box ».
 *
 * - Si VITE_CONTROL_BOX_URL est configurée (portail central), ouvre cette URL.
 * - Sinon, ouvre /connexion : sur la copie publique, l'utilisateur rejoint SA box
 *   (adresse locale, Tailscale ou URL HTTPS, ou QR code) puis se connecte avec
 *   son compte local ; dans le cockpit servi par la box, /connexion est la page
 *   de connexion directe. Aucun accès anonyme n'est ouvert.
 */
export function ControlBoxButton({
  className = "mp-button mp-button--secondary",
  label = "Contrôler la box",
}: {
  className?: string;
  label?: string;
}) {
  if (CONTROL_BOX_URL) {
    return (
      <a
        className={className}
        href={CONTROL_BOX_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        {label}
        <ExternalLink size={15} aria-hidden="true" />
      </a>
    );
  }

  return (
    <Link className={className} to="/connexion">
      {label}
    </Link>
  );
}
