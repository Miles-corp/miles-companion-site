import { useCallback, useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Copy,
  ExternalLink,
  Globe2,
  KeyRound,
  Loader2,
  Play,
  RotateCw,
  ShieldAlert,
  Square,
} from "lucide-react";
import { api, errorMessage } from "../api";

type TunnelState = {
  service: string;
  active: boolean;
  configured: boolean;
  provider: string;
  domain: string;
  token_set: boolean;
  installed: boolean;
};

export function TunnelCard() {
  const [state, setState] = useState<TunnelState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [provider, setProvider] = useState("cloudflare");
  const [domain, setDomain] = useState("");
  const [token, setToken] = useState("");
  const [copied, setCopied] = useState(false);

  const apply = useCallback((next: TunnelState) => {
    setState(next);
    setProvider(next.provider || "cloudflare");
    setDomain(next.domain || "");
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      apply(await api.tunnelStatus());
    } catch (exc) {
      setState(null);
      setError(errorMessage(exc));
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(label: string, action: () => Promise<TunnelState>, success: string) {
    setBusy(label);
    setError(null);
    setMessage(null);
    try {
      apply(await action());
      setMessage(success);
      setToken("");
    } catch (exc) {
      setError(errorMessage(exc));
    } finally {
      setBusy(null);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    await run(
      "save",
      () => api.tunnelSet(provider, domain.trim(), token.trim()),
      "Tunnel enregistré — le service redémarre avec le nouveau réglage.",
    );
  }

  async function copy() {
    if (!state?.domain) return;
    try {
      await navigator.clipboard.writeText(`https://${state.domain}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* presse-papiers refusé : l'adresse reste visible */
    }
  }

  const url = state?.domain ? `https://${state.domain}` : "";
  const badge = state?.active
    ? {
        text: "actif",
        tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
      }
    : state?.configured
      ? {
          text: "configuré, arrêté",
          tone: "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300",
        }
      : {
          text: "non configuré",
          tone: "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300",
        };

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15 }}
      className="surface mt-5 p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <Globe2 size={18} aria-hidden="true" className="text-brand-600 dark:text-brand-300" />
            Tunnel public
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-faint">
            Le site est servi par la box dès qu'elle répond. Ce tunnel donne l'accès depuis
            Internet, sans passer par Netlify. Le jeton ngrok reste sur la box et n'est jamais
            renvoyé au navigateur.
          </p>
        </div>
        <span className={`rounded-pill px-2.5 py-1 text-xs font-medium ${badge.tone}`}>
          {loading ? "vérification…" : badge.text}
        </span>
      </div>

      {!loading && state && !state.installed ? (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Le binaire du fournisseur n'est pas installé sur cette box : le tunnel ne peut pas démarrer.
          Réinstallez la box depuis une ISO à jour, ou installez cloudflared/ngrok en SSH.
        </p>
      ) : null}

      {url ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-900/5 bg-white/60 px-4 py-3 dark:border-white/5 dark:bg-white/[0.03]">
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 flex-1 truncate font-mono text-sm text-brand-700 hover:underline dark:text-brand-200"
          >
            {url}
          </a>
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex items-center gap-1.5 rounded-pill border border-slate-900/10 px-3 py-1.5 text-xs font-medium transition hover:bg-white dark:border-white/10 dark:hover:bg-white/10"
          >
            {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
            {copied ? "copié" : "copier"}
          </button>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-pill border border-slate-900/10 px-3 py-1.5 text-xs font-medium transition hover:bg-white dark:border-white/10 dark:hover:bg-white/10"
          >
            <ExternalLink size={13} aria-hidden="true" />
            ouvrir
          </a>
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {error}
        </p>
      ) : null}
      {message ? (
        <p
          role="status"
          className="mt-4 flex items-start gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          <Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {message}
        </p>
      ) : null}

      <form onSubmit={(event) => void save(event)} className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <label
            htmlFor="tunnel-provider"
            className="block text-xs font-medium text-ink-soft dark:text-slate-300"
          >
            Fournisseur
          </label>
          <select
            id="tunnel-provider"
            value={provider}
            onChange={(event) => setProvider(event.target.value)}
            className="w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-white/10 dark:bg-white/[0.04]"
          >
            <option value="cloudflare">Cloudflare Tunnel (recommandé)</option>
            <option value="ngrok">ngrok</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor="tunnel-domain"
            className="block text-xs font-medium text-ink-soft dark:text-slate-300"
          >
            Domaine public
          </label>
          <input
            id="tunnel-domain"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
            placeholder="miles.exemple.fr"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 font-mono text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-white/10 dark:bg-white/[0.04]"
          />
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor="tunnel-token"
            className="flex items-center gap-1.5 text-xs font-medium text-ink-soft dark:text-slate-300"
          >
            <KeyRound size={13} aria-hidden="true" />
            Jeton du tunnel {state?.token_set ? "(déjà enregistré)" : ""}
          </label>
          <input
            id="tunnel-token"
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder={state?.token_set ? "laisser vide pour conserver" : "jeton du tunnel"}
            autoComplete="new-password"
            spellCheck={false}
            className="w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-white/10 dark:bg-white/[0.04]"
          />
        </div>
        <p className="text-xs text-ink-faint sm:col-span-2">
          Le jeton est écrit dans un fichier root (0640) et n'apparaît ni dans le journal ni dans
          cette page. Cloudflare : configure le domaine public dans Zero Trust → Networks → Tunnels
          (service http://localhost:8787). ngrok : réserve le domaine dans le tableau de bord.
        </p>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button
            type="submit"
            disabled={
              Boolean(busy) ||
              !domain.trim() ||
              (!state?.token_set && token.trim().length < 16)
            }
            className="inline-flex items-center gap-2 rounded-pill bg-gradient-to-r from-brand-600 to-lagoon-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lift transition hover:-translate-y-0.5 disabled:opacity-60"
          >
            {busy === "save" ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound size={15} aria-hidden="true" />
            )}
            Enregistrer
          </button>
          <button
            type="button"
            onClick={() =>
              void run("start", () => api.tunnelAction("start"), "Tunnel démarré.")
            }
            disabled={Boolean(busy) || !state?.configured || state?.active}
            className="inline-flex items-center gap-2 rounded-pill border border-slate-900/10 px-4 py-2.5 text-sm font-medium transition hover:bg-white disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/10"
          >
            {busy === "start" ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <Play size={15} aria-hidden="true" />
            )}
            Démarrer
          </button>
          <button
            type="button"
            onClick={() =>
              void run("restart", () => api.tunnelAction("restart"), "Tunnel redémarré.")
            }
            disabled={Boolean(busy) || !state?.configured}
            className="inline-flex items-center gap-2 rounded-pill border border-slate-900/10 px-4 py-2.5 text-sm font-medium transition hover:bg-white disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/10"
          >
            {busy === "restart" ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <RotateCw size={15} aria-hidden="true" />
            )}
            Redémarrer
          </button>
          <button
            type="button"
            onClick={() => void run("stop", () => api.tunnelAction("stop"), "Tunnel arrêté.")}
            disabled={Boolean(busy) || !state?.active}
            className="inline-flex items-center gap-2 rounded-pill border border-rose-200 px-4 py-2.5 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/20 dark:text-rose-300 dark:hover:bg-rose-500/10"
          >
            {busy === "stop" ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <Square size={15} aria-hidden="true" />
            )}
            Arrêter
          </button>
        </div>
      </form>
    </motion.section>
  );
}
