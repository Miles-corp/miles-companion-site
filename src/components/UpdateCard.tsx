import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  Download,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Undo2,
} from "lucide-react";
import { api, ApiError, errorMessage } from "../api";
import { formatBytes, formatDate } from "../format";
import type { UpdateStatus } from "../types";

const POLL_MS = 3000;
const POLL_TRIES = 40;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function UpdateCard() {
  const [state, setState] = useState<UpdateStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmRollback, setConfirmRollback] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setState(await api.updatesStatus());
    } catch (exc) {
      setError(errorMessage(exc));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function check() {
    setBusy("check");
    setError(null);
    setMessage(null);
    try {
      const next = await api.updatesCheck();
      setState(next);
      setMessage(
        next.available
          ? `Version ${next.available.version} disponible.`
          : "Aucune mise à jour disponible.",
      );
    } catch (exc) {
      setError(errorMessage(exc));
    } finally {
      setBusy(null);
    }
  }

  async function waitForVersion(before: string, label: string) {
    for (let attempt = 0; attempt < POLL_TRIES; attempt += 1) {
      await sleep(POLL_MS);
      try {
        const next = await api.updatesStatus();
        setState(next);
        if (next.installed !== before) {
          setMessage(`${label} ${next.installed} terminé.`);
          return true;
        }
      } catch {
        /* la box redémarre : on réessaie */
      }
    }
    setError("La box n'a pas répondu après l'opération. Vérifiez son état.");
    return false;
  }

  async function apply() {
    const before = state?.installed || "";
    setBusy("apply");
    setError(null);
    setMessage("Installation en cours — la box redémarre, la page se reconnecte automatiquement.");
    try {
      const next = await api.updatesApply();
      setState(next);
      setMessage(`Mise à jour ${next.installed} installée.`);
      setBusy(null);
      return;
    } catch (exc) {
      if (exc instanceof ApiError) {
        setError(errorMessage(exc));
        setBusy(null);
        return;
      }
      /* coupure réseau attendue pendant le redémarrage : on interroge l'état */
    }
    await waitForVersion(before, "Mise à jour");
    setBusy(null);
  }

  async function rollback() {
    if (!confirmRollback) {
      setConfirmRollback(true);
      return;
    }
    setConfirmRollback(false);
    const before = state?.installed || "";
    setBusy("rollback");
    setError(null);
    setMessage("Retour à la version précédente…");
    try {
      const next = await api.updatesRollback();
      setState(next);
      setMessage(`Version ${next.installed} restaurée.`);
      setBusy(null);
      return;
    } catch (exc) {
      if (exc instanceof ApiError) {
        setError(errorMessage(exc));
        setBusy(null);
        return;
      }
    }
    await waitForVersion(before, "Retour");
    setBusy(null);
  }

  const installed = state?.installed || "—";

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="surface mt-5 p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <ArrowUpCircle size={18} aria-hidden="true" className="text-brand-600 dark:text-brand-300" />
            Mises à jour de la box
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-faint">
            Mises à jour signées, vérifiées avant installation, avec retour arrière. La
            vérification est quotidienne ; l'installation reste confirmée par un administrateur.
          </p>
        </div>
        <span className="rounded-pill bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 dark:bg-brand-600/10 dark:text-brand-100">
          version {installed}
        </span>
      </div>

      {loading ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-ink-faint">
          <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          Lecture de l'état…
        </p>
      ) : null}

      {!loading && state && !state.configured ? (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
        >
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Les mises à jour ne sont pas configurées sur cette box (clé publique ou manifeste
          absents).
        </p>
      ) : null}

      {state?.available ? (
        <div className="mt-4 rounded-2xl border border-brand-600/15 bg-brand-50/70 px-4 py-3 dark:border-brand-500/20 dark:bg-brand-600/10">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Download size={15} aria-hidden="true" />
            <strong className="font-semibold">Version {state.available.version} disponible</strong>
            {state.available.size ? (
              <span className="text-xs text-ink-faint">{formatBytes(state.available.size)}</span>
            ) : null}
          </p>
          {state.available.notes ? (
            <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-ink-soft dark:text-slate-300">
              {state.available.notes}
            </p>
          ) : null}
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

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void check()}
          disabled={Boolean(busy)}
          className="inline-flex items-center gap-2 rounded-pill border border-slate-900/10 px-4 py-2.5 text-sm font-medium transition hover:bg-white disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/10"
        >
          {busy === "check" ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw size={15} aria-hidden="true" />
          )}
          Vérifier
        </button>
        <button
          type="button"
          onClick={() => void apply()}
          disabled={Boolean(busy) || !state?.available}
          className="inline-flex items-center gap-2 rounded-pill bg-gradient-to-r from-brand-600 to-lagoon-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lift transition hover:-translate-y-0.5 disabled:opacity-60"
        >
          {busy === "apply" ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <Download size={15} aria-hidden="true" />
          )}
          Installer
        </button>
        {state?.previous ? (
          <button
            type="button"
            onClick={() => void rollback()}
            disabled={Boolean(busy)}
            className="inline-flex items-center gap-2 rounded-pill border border-amber-200 px-4 py-2.5 text-sm font-medium text-amber-800 transition hover:bg-amber-50 disabled:opacity-50 dark:border-amber-500/20 dark:text-amber-300 dark:hover:bg-amber-500/10"
          >
            {busy === "rollback" ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <Undo2 size={15} aria-hidden="true" />
            )}
            {confirmRollback
              ? `Confirmer le retour à ${state.previous}`
              : `Revenir à ${state.previous}`}
          </button>
        ) : null}
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-faint">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck size={12} aria-hidden="true" />
          signature vérifiée
        </span>
        <span>dernière vérification : {formatDate(state?.checked_at)}</span>
        {state?.last_result ? (
          <span>
            dernière opération : {state.last_result.action} {state.last_result.version} (
            {state.last_result.outcome})
          </span>
        ) : null}
        <span>
          services : {state?.services.miles ?? "?"} / {state?.services.companion ?? "?"}
        </span>
      </p>
    </motion.section>
  );
}
