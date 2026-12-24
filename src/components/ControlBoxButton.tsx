import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, LockKeyhole, X } from "lucide-react";
import { CONTROL_BOX_URL } from "../content/presentation";

/**
 * Bouton « Contrôler la box ». Tant que l'URL publique du cockpit n'est pas
 * configurée (VITE_CONTROL_BOX_URL), le bouton ouvre un panneau honnête
 * « bientôt disponible » : aucune redirection cassée pour le grand public.
 */
export function ControlBoxButton({
  className = "mp-button mp-button--secondary",
  label = "Contrôler la box",
}: {
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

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
    <>
      <button
        type="button"
        className={className}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <LockKeyhole size={15} aria-hidden="true" />
        {label}
      </button>
      {open
        ? createPortal(
            <div
              className="mp-modal-backdrop"
              role="presentation"
              onClick={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
          <div
            className="mp-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mp-control-modal-title"
          >
            <button
              ref={closeRef}
              type="button"
              className="mp-modal-close"
              onClick={() => setOpen(false)}
              aria-label="Fermer"
            >
              <X size={18} aria-hidden="true" />
            </button>
            <p className="mp-eyebrow">Cockpit de contrôle</p>
            <h2 id="mp-control-modal-title">Contrôler la box : bientôt en accès public.</h2>
            <p>
              Le cockpit Miles Companion permet déjà de piloter la vraie Miles Box :
              conversation, mémoire, mises à jour et état du boîtier. Aujourd'hui, il
              reste réservé au réseau privé Tailscale des créateurs.
            </p>
            <p className="mp-note">
              Une URL publique sécurisée sera publiée ici prochainement. Aucun accès
              anonyme à la box n'est ouvert.
            </p>
            <div className="mp-actions mp-actions--start">
              <button
                type="button"
                className="mp-button mp-button--primary"
                onClick={() => setOpen(false)}
              >
                Compris
              </button>
            </div>
          </div>
        </div>,
            document.body,
          )
        : null}
    </>
  );
}
