import { useEffect } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import "../appStyles";

/**
 * Page de connexion de la copie publique.
 *
 * La copie publique n'est reliée à aucune box : aucun identifiant, aucun mot
 * de passe et aucune requête ne partent d'ici. Cette page remplace le
 * formulaire de connexion quand VITE_PUBLIC_COPY=1 (voir App.tsx).
 */
export function JoinPage() {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    document.title = "Rejoindre votre box — Miles Companion";
  }, []);

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden="true">
        <span className="blob blob-indigo" />
        <span className="blob blob-cyan" />
        <span className="blob blob-coral" />
      </div>

      <motion.section
        initial={reduceMotion ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="surface w-full max-w-md p-8"
        aria-labelledby="join-title"
      >
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-lagoon-600 text-white shadow-lift">
            <Sparkles size={20} aria-hidden="true" />
          </span>
          <span className="leading-tight">
            <strong className="block text-[15px] font-bold tracking-tight">Miles Companion</strong>
            <small className="text-[11px] uppercase tracking-[0.14em] text-ink-faint">
              copie publique
            </small>
          </span>
        </div>

        <h1 id="join-title" className="mt-7 text-3xl font-extrabold tracking-tight">
          Rejoindre votre box
        </h1>
        <p className="mt-2 text-sm text-ink-soft dark:text-slate-400">
          Cette copie de présentation n'est reliée à aucune box. Le cockpit s'ouvre sur votre box,
          sur votre réseau local. Aucun identifiant ne se saisit ici.
        </p>

        <p className="mt-6 rounded-2xl bg-white/60 px-4 py-3 text-xs leading-relaxed text-ink-faint dark:bg-white/[0.03]">
          Les comptes sont créés sur la box. Un mot de passe saisi ici ne servirait à rien : cette
          page n'en accepte aucun.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            to="/presentation"
            className="inline-flex items-center justify-center gap-2 rounded-pill bg-gradient-to-r from-brand-600 to-lagoon-600 px-5 py-3 text-sm font-semibold text-white shadow-lift transition hover:-translate-y-0.5"
          >
            Découvrir Miles Companion
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 rounded-pill border border-slate-900/10 px-5 py-3 text-sm font-semibold transition hover:-translate-y-0.5 dark:border-white/15"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Revenir à l'accueil
          </Link>
        </div>
      </motion.section>
    </main>
  );
}
