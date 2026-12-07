import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CornerDownLeft, Search, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ACCOUNT_ITEM, PRESENTATION_ITEM, flatNav } from "../navigation";
import { useAuth } from "../auth";

type Command = {
  id: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  run: () => void;
};

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { me, logout, setTheme } = useAuth();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const admin = me?.account.role === "admin";
  const dev = Boolean(me?.preferences.dev_mode);
  const dark = me?.preferences.theme === "dark";

  const commands = useMemo<Command[]>(() => {
    const nav = [...flatNav(admin, dev), ACCOUNT_ITEM, PRESENTATION_ITEM].map((item) => ({
      id: item.to,
      label: item.label,
      hint: "Page",
      icon: item.icon,
      run: () => {
        navigate(item.to);
        onClose();
      },
    }));
    const actions: Command[] = [
      {
        id: "theme",
        label: dark ? "Passer au thème clair" : "Passer au thème sombre",
        hint: "Apparence",
        icon: dark ? ACCOUNT_ITEM.icon : ACCOUNT_ITEM.icon,
        run: () => {
          void setTheme(dark ? "light" : "dark");
          onClose();
        },
      },
      {
        id: "logout",
        label: "Quitter la session",
        hint: "Compte",
        icon: ACCOUNT_ITEM.icon,
        run: () => {
          void logout().then(() => navigate("/connexion", { replace: true }));
          onClose();
        },
      },
    ];
    return [...nav, ...actions];
  }, [admin, dev, dark, navigate, onClose, setTheme, logout]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => `${c.label} ${c.hint || ""}`.toLowerCase().includes(q));
  }, [commands, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setIndex((current) => Math.min(current + 1, filtered.length - 1));
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setIndex((current) => Math.max(current - 1, 0));
      }
      if (event.key === "Enter") {
        event.preventDefault();
        filtered[index]?.run();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, filtered, index, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/40 px-4 pt-[12vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={onClose}
          role="presentation"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Palette de commandes"
            className="w-full max-w-xl overflow-hidden rounded-hero border border-slate-900/10 bg-white/95 shadow-lift backdrop-blur-xl dark:border-white/10 dark:bg-[#0d1017]/95"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-slate-900/5 px-4 py-3 dark:border-white/5">
              <Search size={16} className="shrink-0 text-ink-faint" aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setIndex(0);
                }}
                placeholder="Aller à une page, changer de thème…"
                aria-label="Rechercher une commande"
                className="w-full bg-transparent text-sm outline-none placeholder:text-ink-faint"
              />
              <button
                type="button"
                onClick={onClose}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-faint hover:bg-slate-100 dark:hover:bg-white/10"
                aria-label="Fermer la palette"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <ul role="listbox" aria-label="Commandes" className="max-h-[52vh] overflow-y-auto py-2">
              {filtered.length === 0 ? (
                <li className="px-4 py-6 text-center text-sm text-ink-faint">Aucun résultat.</li>
              ) : (
                filtered.map((command, position) => (
                  <li key={command.id} role="option" aria-selected={position === index}>
                    <button
                      type="button"
                      onMouseEnter={() => setIndex(position)}
                      onClick={command.run}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm ${
                        position === index
                          ? "bg-brand-50 text-brand-700 dark:bg-white/10 dark:text-white"
                          : "text-ink-soft dark:text-slate-300"
                      }`}
                    >
                      <command.icon size={16} aria-hidden="true" />
                      <span className="flex-1 truncate">{command.label}</span>
                      {command.hint ? (
                        <span className="text-[10.5px] uppercase tracking-[0.12em] text-ink-faint">
                          {command.hint}
                        </span>
                      ) : null}
                      {position === index ? (
                        <CornerDownLeft size={13} className="text-ink-faint" aria-hidden="true" />
                      ) : null}
                    </button>
                  </li>
                ))
              )}
            </ul>
            <p className="border-t border-slate-900/5 px-4 py-2 text-[11px] text-ink-faint dark:border-white/5">
              ↑↓ pour parcourir · Entrée pour ouvrir · Échap pour fermer
            </p>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
