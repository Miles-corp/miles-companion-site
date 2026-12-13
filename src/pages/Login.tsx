import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Loader2, LogIn, LogOut, Sparkles, UserPlus } from "lucide-react";
import { useAuth } from "../auth";
import { api, errorMessage } from "../api";
import "../appStyles";

export function LoginPage() {
  const reduceMotion = useReducedMotion();
  const { me, login, logout, refresh, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"login" | "bootstrap">("login");
  const [needsAdmin, setNeedsAdmin] = useState(false);
  const [canBootstrap, setCanBootstrap] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    document.title = "Connexion — Miles Companion";
  }, []);

  useEffect(() => {
    let alive = true;
    api
      .bootstrapStatus()
      .then((status) => {
        if (!alive) return;
        setNeedsAdmin(status.needs_admin);
        setCanBootstrap(status.can_bootstrap);
        if (status.needs_admin) setMode("bootstrap");
      })
      .catch(() => {
        /* box plus ancienne : le formulaire de connexion reste disponible */
      });
    return () => {
      alive = false;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (mode === "bootstrap" && password !== confirm) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    busyRef.current = true;
    setError(null);
    setBusy(true);
    try {
      if (mode === "bootstrap") {
        await api.bootstrap(username.trim(), password);
        await refresh();
        navigate("/", { replace: true });
        return;
      }
      await login(username.trim(), password);
      const from = (location.state as { from?: string } | null)?.from || "/";
      navigate(from === "/connexion" ? "/" : from, { replace: true });
    } catch (exc) {
      setError(errorMessage(exc));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function signOut() {
    setError(null);
    try {
      await logout();
    } catch (exc) {
      setError(errorMessage(exc));
    }
  }

  const bootstrap = mode === "bootstrap";
  const blockedBootstrap = needsAdmin && !canBootstrap;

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
        aria-labelledby="login-title"
      >
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-lagoon-600 text-white shadow-lift">
            <Sparkles size={20} aria-hidden="true" />
          </span>
          <span className="leading-tight">
            <strong className="block text-[15px] font-bold tracking-tight">Miles Companion</strong>
            <small className="text-[11px] uppercase tracking-[0.14em] text-ink-soft">
              cockpit local
            </small>
          </span>
        </div>

        <h1 id="login-title" className="mt-7 text-3xl font-extrabold tracking-tight">
          {bootstrap ? "Créer le premier compte" : "Ouvrir la session"}
        </h1>
        <p className="mt-2 text-sm text-ink-soft dark:text-slate-400">
          {bootstrap
            ? "Aucun compte n'existe encore sur cette box. Créez le compte administrateur ; les comptes suivants seront créés depuis Réglages."
            : "Connectez-vous avec le compte de cette box. Aucun compte public, aucun envoi d'e-mail, aucune ressource distante."}
        </p>

        {me ? (
          <div className="mt-6 rounded-2xl border border-brand-500/20 bg-brand-500/5 px-4 py-3">
            <p className="text-sm">
              Session ouverte : <strong>{me.account.username}</strong>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-pill bg-gradient-to-r from-brand-600 to-lagoon-600 px-4 py-2 text-xs font-semibold text-white shadow-lift"
              >
                Ouvrir le cockpit
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-2 rounded-pill border border-slate-900/10 px-4 py-2 text-xs font-semibold dark:border-white/15"
              >
                <LogOut size={14} aria-hidden="true" />
                Se déconnecter
              </button>
            </div>
          </div>
        ) : null}

        {me ? null : blockedBootstrap ? (
          <div className="mt-6 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            Aucun compte n'existe encore. Ouvrez cette page sur la box elle-même
            (<code className="font-mono">127.0.0.1:8787</code>) pour créer le premier
            administrateur.
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="username" className="block text-xs font-medium text-ink-soft dark:text-slate-300">
                Identifiant
              </label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
                minLength={3}
                autoFocus
                className="w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-white/10 dark:bg-white/[0.04]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-xs font-medium text-ink-soft dark:text-slate-300">
                Mot de passe
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete={bootstrap ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={12}
                className="w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-white/10 dark:bg-white/[0.04]"
              />
            </div>

            {bootstrap ? (
              <div className="space-y-1.5">
                <label htmlFor="confirm" className="block text-xs font-medium text-ink-soft dark:text-slate-300">
                  Confirmer le mot de passe
                </label>
                <input
                  id="confirm"
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                  minLength={12}
                  className="w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-white/10 dark:bg-white/[0.04]"
                />
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy || loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-pill bg-gradient-to-r from-brand-600 to-lagoon-600 px-5 py-3 text-sm font-semibold text-white shadow-lift transition hover:-translate-y-0.5 disabled:opacity-70"
            >
              {busy ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : bootstrap ? (
                <UserPlus size={16} aria-hidden="true" />
              ) : (
                <LogIn size={16} aria-hidden="true" />
              )}
              {busy ? "Patientez…" : bootstrap ? "Créer le compte" : "Se connecter"}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-xs">
          <Link to="/presentation" className="text-brand-700 underline-offset-2 hover:underline dark:text-brand-300">
            Découvrir Miles Companion
          </Link>
        </p>

        <p className="mt-4 rounded-2xl bg-white/60 px-4 py-3 text-[11px] leading-relaxed text-ink-faint dark:bg-white/[0.03]">
          Le premier compte est administrateur. Les suivants se créent dans le cockpit, par un
          administrateur. Si la page est ouverte depuis un autre appareil, le premier compte doit
          être créé sur la box (<code className="font-mono">127.0.0.1</code>).
        </p>
      </motion.section>

      <p className="mt-6 text-center text-[11px] text-ink-faint">
        Écoute locale uniquement · <code className="font-mono">127.0.0.1</code> · aucune requête
        sortante
      </p>
    </main>
  );
}
