import { useCallback, useEffect, useState } from "react";
import { Check, CreditCard, KeyRound, Loader2, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { useToast } from "../toast";

type Plan = {
  id: string;
  name: string;
  price_cents: number;
  duration_days: number;
  daily_token_limit: number;
  providers: string[];
  is_free: boolean;
  active: boolean;
};

type PlansData = {
  plans: Plan[];
  subscription: {
    plan_id: string;
    status: string;
    plan: { id: string; name: string; daily_token_limit: number };
    expires_at?: number | null;
  } | null;
  usage: { tokens_today: number; messages_today: number; daily_token_limit: number; remaining: number };
  providers_available: string[];
  is_admin: boolean;
  provider_keys?: Array<{ provider: string; configured: boolean; model: string; tested_ok: boolean }>;
  accounts?: Array<{ account_id: string; username: string; display_name: string; role: string; subscription: { plan_id: string; status: string } | null }>;
};

const PROVIDERS = ["groq", "gemini", "openai", "anthropic", "mistral", "openai_compat"];

function priceLabel(cents: number): string {
  return cents === 0 ? "Gratuit" : `${(cents / 100).toFixed(2).replace(".", ",")} €`;
}

export function PlansPage() {
  const { me } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<PlansData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keyProvider, setKeyProvider] = useState("groq");
  const [keyValue, setKeyValue] = useState("");
  const [keyModel, setKeyModel] = useState("");
  const [assignAccount, setAssignAccount] = useState("");
  const [assignPlan, setAssignPlan] = useState("gratuit");

  const load = useCallback(async () => {
    setError(null);
    try {
      const next = await api.plans();
      setData(next);
      if (next.accounts?.length && !assignAccount) setAssignAccount(next.accounts[0].account_id);
    } catch (exc) {
      setError(errorMessage(exc));
    }
  }, [assignAccount]);

  useEffect(() => {
    void load();
  }, [load]);

  async function choose(planId: string) {
    setBusy(planId);
    try {
      const res = await api.selectPlan(planId);
      toast.show(res.message || "Forfait mis à jour.", res.status === "active" ? "ok" : "info");
      await load();
    } catch (exc) {
      toast.show(errorMessage(exc), "error");
    } finally {
      setBusy(null);
    }
  }

  async function saveKey() {
    if (!keyValue.trim()) {
      toast.show("Collez d'abord la clé API.", "error");
      return;
    }
    setBusy("key");
    try {
      const res = await api.adminAddProviderKey(keyProvider, keyValue.trim(), keyModel.trim());
      toast.show(`Clé ${res.provider} enregistrée chiffrée sur la box (test OK).`, "ok");
      setKeyValue("");
      setKeyModel("");
      await load();
    } catch (exc) {
      toast.show(errorMessage(exc), "error");
    } finally {
      setBusy(null);
    }
  }

  async function removeKey(provider: string) {
    setBusy("del-" + provider);
    try {
      await api.adminDeleteProviderKey(provider);
      toast.show(`Clé ${provider} supprimée.`, "ok");
      await load();
    } catch (exc) {
      toast.show(errorMessage(exc), "error");
    } finally {
      setBusy(null);
    }
  }

  async function assign() {
    if (!assignAccount) return;
    setBusy("assign");
    try {
      await api.adminAssignPlan(assignAccount, assignPlan);
      toast.show("Forfait activé pour ce compte.", "ok");
      await load();
    } catch (exc) {
      toast.show(errorMessage(exc), "error");
    } finally {
      setBusy(null);
    }
  }

  const current = data?.subscription;
  const usage = data?.usage;
  const percent = usage && usage.daily_token_limit ? Math.min(100, Math.round((usage.tokens_today / usage.daily_token_limit) * 100)) : 0;
  const admin = Boolean(me?.account.role === "admin") || Boolean(data?.is_admin);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">Forfaits & IA</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Choisir son forfait</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-soft dark:text-slate-400">
            Les fournisseurs IA sont configurés par l'administrateur de la box. Chaque forfait donne accès à certaines IA avec un quota de tokens par jour ; toutes les réponses gardent l'identité MILES.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-slate-900/10 bg-white/70 px-4 text-sm dark:border-white/10 dark:bg-white/5">
          <RefreshCw size={15} aria-hidden="true" /> Actualiser
        </button>
      </header>

      {error ? <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">{error}</p> : null}

      <section className="surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Forfait actuel</h2>
            <p className="text-sm text-ink-soft dark:text-slate-400">
              {current ? `${current.plan.name} — ${current.status === "active" ? "actif" : current.status === "pending" ? "en attente d'activation" : "expiré"}` : "Aucun forfait choisi pour l'instant."}
            </p>
          </div>
          {usage && current?.status === "active" ? (
            <div className="min-w-[220px] text-right text-xs text-ink-soft dark:text-slate-300">
              <div className="font-semibold">{usage.tokens_today.toLocaleString("fr-FR")} / {usage.daily_token_limit.toLocaleString("fr-FR")} tokens aujourd'hui</div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${percent}%` }} />
              </div>
            </div>
          ) : null}
        </div>
        {data && data.providers_available.length > 0 ? (
          <p className="mt-3 text-xs text-ink-faint">Fournisseurs configurés sur la box : {data.providers_available.join(", ")}.</p>
        ) : (
          <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">Aucun fournisseur configuré pour l'instant : activez l'IA locale (Ollama) ou ajoutez une clé API ci-dessous.</p>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {(data?.plans || []).map((plan) => {
          const isCurrent = current?.plan_id === plan.id && current?.status === "active";
          const isPending = current?.plan_id === plan.id && current?.status === "pending";
          return (
            <article key={plan.id} className="surface flex flex-col p-5">
              <div className="flex items-center gap-2">
                <CreditCard size={17} aria-hidden="true" className="text-brand-600 dark:text-brand-300" />
                <h3 className="text-base font-bold">{plan.name}</h3>
              </div>
              <p className="mt-2 text-2xl font-extrabold">{priceLabel(plan.price_cents)}</p>
              <p className="text-xs text-ink-faint">{plan.duration_days > 0 ? `${plan.duration_days} jours` : "Sans expiration"}</p>
              <ul className="mt-3 space-y-1.5 text-sm text-ink-soft dark:text-slate-300">
                <li>{plan.daily_token_limit.toLocaleString("fr-FR")} tokens / jour</li>
                <li>IA : {plan.providers.join(", ")}</li>
              </ul>
              <button
                type="button"
                disabled={busy !== null || isCurrent}
                onClick={() => void choose(plan.id)}
                className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-pill bg-brand-600 px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy === plan.id ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : isCurrent ? <Check size={15} aria-hidden="true" /> : null}
                {isCurrent ? "Forfait actuel" : isPending ? "En attente d'activation" : plan.is_free ? "Choisir le forfait gratuit" : "Demander ce forfait"}
              </button>
            </article>
          );
        })}
      </section>

      {admin ? (
        <section className="surface space-y-6 p-5 sm:p-6">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold"><KeyRound size={18} aria-hidden="true" /> Clés API (administrateur)</h2>
            <p className="mt-1 text-sm text-ink-soft dark:text-slate-400">
              Les clés sont testées puis chiffrées au repos sur la box ; elles ne sont jamais réaffichées ni journalisées.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <select value={keyProvider} onChange={(e) => setKeyProvider(e.target.value)} className="min-h-11 rounded-2xl border border-slate-900/10 bg-white/80 px-3 text-sm dark:border-white/10 dark:bg-white/5">
              {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <input type="password" value={keyValue} onChange={(e) => setKeyValue(e.target.value)} placeholder="Coler la clé API ici" autoComplete="off" className="min-h-11 rounded-2xl border border-slate-900/10 bg-white/80 px-3 text-sm dark:border-white/10 dark:bg-white/5" />
            <input value={keyModel} onChange={(e) => setKeyModel(e.target.value)} placeholder="Modèle (optionnel)" className="min-h-11 rounded-2xl border border-slate-900/10 bg-white/80 px-3 text-sm dark:border-white/10 dark:bg-white/5" />
          </div>
          <button type="button" onClick={() => void saveKey()} disabled={busy === "key"} className="inline-flex min-h-11 items-center gap-2 rounded-pill bg-brand-600 px-4 text-sm font-semibold text-white disabled:opacity-60">
            {busy === "key" ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}
            Tester et enregistrer la clé
          </button>
          <div className="space-y-2">
            {(data?.provider_keys || []).map((item) => (
              <div key={item.provider} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-900/5 bg-white/60 px-4 py-2.5 text-sm dark:border-white/5 dark:bg-white/[0.03]">
                <span><strong>{item.provider}</strong> · {item.configured ? `clé configurée (${item.model})` : "aucune clé"}</span>
                {item.configured ? (
                  <button type="button" onClick={() => void removeKey(item.provider)} disabled={busy === "del-" + item.provider} className="inline-flex items-center gap-1.5 rounded-pill border border-rose-300/40 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-200">
                    <Trash2 size={13} aria-hidden="true" /> Supprimer
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <div className="border-t border-slate-900/10 pt-4 dark:border-white/10">
            <h3 className="text-sm font-semibold">Activer un forfait pour un compte</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <select value={assignAccount} onChange={(e) => setAssignAccount(e.target.value)} className="min-h-11 rounded-2xl border border-slate-900/10 bg-white/80 px-3 text-sm dark:border-white/10 dark:bg-white/5">
                {(data?.accounts || []).map((acc) => <option key={acc.account_id} value={acc.account_id}>{acc.display_name || acc.username} ({acc.username})</option>)}
              </select>
              <select value={assignPlan} onChange={(e) => setAssignPlan(e.target.value)} className="min-h-11 rounded-2xl border border-slate-900/10 bg-white/80 px-3 text-sm dark:border-white/10 dark:bg-white/5">
                {(data?.plans || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <button type="button" onClick={() => void assign()} disabled={busy === "assign" || !assignAccount} className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-slate-900/10 px-4 text-sm dark:border-white/10">
                Activer
              </button>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
