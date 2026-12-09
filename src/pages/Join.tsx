import { useEffect } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Network, QrCode, Sparkles } from "lucide-react";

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
        className="surface w-full max-w-lg p-8"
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
          Cette page présente Miles Companion. Elle n'est reliée à aucune box. Aucun mot de passe
          ne se saisit ici.
        </p>

        <ol className="mt-6 space-y-4">
          <li className="flex gap-3">
            <span className="mc-num grid h-7 w-7 flex-none place-items-center rounded-full bg-brand-600/10 text-xs font-bold text-brand-700 dark:text-brand-300">
              1
            </span>
            <p className="text-sm text-ink-soft dark:text-slate-300">
              Mettez la box sous tension et reliez-la à votre réseau.
            </p>
          </li>
          <li className="flex gap-3">
            <span className="mc-num grid h-7 w-7 flex-none place-items-center rounded-full bg-brand-600/10 text-xs font-bold text-brand-700 dark:text-brand-300">
              2
            </span>
            <p className="text-sm text-ink-soft dark:text-slate-300">
              Ouvrez l'adresse de la box depuis le même réseau, par exemple{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] dark:bg-white/10">
                http://miles.local
              </code>
              .
            </p>
          </li>
          <li className="flex gap-3">
            <span className="mc-num grid h-7 w-7 flex-none place-items-center rounded-full bg-brand-600/10 text-xs font-bold text-brand-700 dark:text-brand-300">
              3
            </span>
            <p className="text-sm text-ink-soft dark:text-slate-300">
              La session s'ouvre sur la box. Le mot de passe est créé et vérifié sur la box, jamais
              ici.
            </p>
          </li>
        </ol>

        <p className="mt-6 rounded-2xl bg-white/60 px-4 py-3 text-xs leading-relaxed text-ink-faint dark:bg-white/[0.03]">
          Pas encore de box ? Découvrez ce que fait Miles Companion, et ce qu'il ne fait pas.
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

        <p className="mt-6 flex flex-wrap items-center gap-4 text-[11px] text-ink-faint">
          <span className="inline-flex items-center gap-1.5">
            <Network size={13} aria-hidden="true" /> Réseau local uniquement
          </span>
          <span className="inline-flex items-center gap-1.5">
            <QrCode size={13} aria-hidden="true" /> L'adresse est aussi sur la boîte
          </span>
        </p>
      </motion.section>
    </main>
  );
}
