import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/**
 * Popup modale générique du site public (portal dans <body>, role=dialog,
 * focus piégé, Échap, fond cliquable, focus rendu à l'élément d'origine).
 * Gère l'imbrication : seule la popup du dessus capte Échap et Tab.
 */
const modalStack: symbol[] = [];
let savedBodyOverflow: string | null = null;

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visibleFocusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => {
    if (element.hasAttribute("disabled") || element.getAttribute("aria-hidden") === "true") {
      return false;
    }
    return element.getClientRects().length > 0;
  });
}

export interface PublicModalProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  onClose?: () => void;
  closeDisabled?: boolean;
  closeLabel?: string;
  hideClose?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  children: ReactNode;
}

export function PublicModal({
  eyebrow,
  title,
  onClose,
  closeDisabled = false,
  closeLabel = "Fermer la fenêtre",
  hideClose = false,
  size = "md",
  className = "",
  children,
}: PublicModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const token = Symbol("modal");
    modalStack.push(token);
    if (modalStack.length === 1) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    const previousActive =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusInitial = () => {
      if (!dialogRef.current) return;
      const preferred = dialog.querySelector<HTMLElement>("[data-autofocus]");
      const focusables = visibleFocusables(dialog);
      (preferred ?? focusables[0] ?? dialog).focus({ preventScroll: true });
    };
    const frame = window.requestAnimationFrame(focusInitial);

    const onKeyDown = (event: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      if (event.key === "Escape") {
        if (!closeDisabledRef.current && onCloseRef.current) {
          event.preventDefault();
          event.stopPropagation();
          onCloseRef.current();
        }
        return;
      }
      if (event.key !== "Tab") return;
      const root = dialogRef.current;
      if (!root) return;
      const focusables = visibleFocusables(root);
      if (focusables.length === 0) {
        event.preventDefault();
        root.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === root || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown, true);
      const index = modalStack.indexOf(token);
      if (index >= 0) modalStack.splice(index, 1);
      if (modalStack.length === 0) {
        document.body.style.overflow = savedBodyOverflow ?? "";
        savedBodyOverflow = null;
      }
      if (previousActive && document.contains(previousActive)) {
        previousActive.focus({ preventScroll: true });
      }
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="mp-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (!closeDisabledRef.current && onCloseRef.current) onCloseRef.current();
      }}
    >
      <div
        ref={dialogRef}
        className={`mp-modal mp-modal--${size}${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="mp-modal-head">
          <div className="mp-modal-head-copy">
            {eyebrow ? <p className="mp-eyebrow">{eyebrow}</p> : null}
            <h2 id={titleId}>{title}</h2>
          </div>
          {!hideClose && onClose ? (
            <button
              type="button"
              className="mp-modal-close"
              onClick={onClose}
              aria-label={closeLabel}
              disabled={closeDisabled}
            >
              <X size={18} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <div className="mp-modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
