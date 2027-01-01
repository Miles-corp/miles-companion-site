import { useCallback, useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Loader2,
  Radar,
  RefreshCw,
  ShieldAlert,
  Wifi,
} from "lucide-react";
import { api, errorMessage } from "../api";
import type { RoombaDevice, RoombaJob, RoombaReport, RoombaScanResult, RoombaStatus } from "../types";

const STATE_LABELS: Record<string, string> = {
  running: "en cours",
  done: "prête",
  failed: "échec",
  needs_setup_mode: "mode configuration requis",
  needs_credentials: "identifiants requis",
  unsupported: "modèle non pris en charge",
  dry_run: "simulation",
};

function stateTone(state: string | undefined): string {
  if (state === "done") {
    return "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  if (state === "failed" || state === "unsupported") {
    return "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (state === "needs_setup_mode" || state === "needs_credentials") {
    return "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300";
  }
  return "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300";
}

function DeviceSummary({ device }: { device: RoombaDevice }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <strong className="text-sm">{device.name || "Roomba"}</strong>
      <span className="text-xs text-ink-faint">
        {device.model || "modèle inconnu"}
        {device.sku ? ` · ${device.sku}` : ""}
        {device.ip ? ` · ${device.ip}` : ""}
      </span>
      {device.control ? (
        <span
          className={`rounded-pill px-2 py-0.5 text-[10px] font-medium ${
            device.control === "unsupported" ? stateTone("unsupported") : stateTone("done")
          }`}
        >
          {device.control === "mqtt-tls"
            ? "contrôle local"
            : device.control === "unsupported"
              ? "non pris en charge"
              : device.control}
        </span>
      ) : null}
    </div>
  );
}

function ReportBlock({ report }: { report: RoombaReport }) {
  const state = report.state || (report.ok ? "done" : "failed");
  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-slate-900/10 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${stateTone(state)}`}>
          {STATE_LABELS[state] || state}
        </span>
        {report.dry_run ? (
          <span className="text-[11px] text-ink-faint">aucune modification réseau</span>
        ) : null}
      </div>
      {report.message ? <p className="text-sm">{report.message}</p> : null}
      {report.action_required ? (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{report.action_required}</span>
        </p>
      ) : null}
      {report.next_step ? (
        <p className="text-xs text-ink-soft dark:text-slate-300">{report.next_step}</p>
      ) : null}
      {report.device ? <DeviceSummary device={report.device} /> : null}
      {report.warnings && report.warnings.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-xs text-amber-800 dark:text-amber-300">
          {report.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
      {report.planned_steps && report.planned_steps.length > 0 ? (
        <details className="text-xs text-ink-faint">
          <summary className="cursor-pointer select-none font-medium">
            Étapes prévues ({report.planned_steps.length})
          </summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            {report.planned_steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}

export function RoombaCard() {
  const [status, setStatus] = useState<RoombaStatus | null>(null);
  const [scan, setScan] = useState<RoombaScanResult | null>(null);
  const [plan, setPlan] = useState<RoombaReport | null>(null);
  const [job, setJob] = useState<RoombaJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [ssid, setSsid] = useState("");
  const [psk, setPsk] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [encoding, setEncoding] = useState<"auto" | "plain" | "hex">("auto");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [roomba, wifi] = await Promise.allSettled([api.roombaStatus(), api.wifiStatus()]);
      if (roomba.status === "fulfilled") {
        setStatus(roomba.value);
        if (roomba.value.job?.state === "running") {
          const current = await api.roombaJob().catch(() => null);
          if (current?.job) setJob(current.job);
        }
      } else {
        throw roomba.reason;
      }
      if (wifi.status === "fulfilled") {
        const wifiStatus = wifi.value.status as { wifi?: { ssid?: string } } | undefined;
        const currentSsid = wifiStatus?.wifi?.ssid || "";
        if (currentSsid) setSsid((value) => value || currentSsid);
      }
    } catch (exc) {
      setError(errorMessage(exc));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Suivi du job de mise en service (interrogation toutes les 1,5 s).
  useEffect(() => {
    if (job?.state !== "running") return undefined;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const result = await api.roombaJob();
        if (cancelled) return;
        setJob(result.job);
        if (result.job && result.job.state !== "running") {
          if (result.job.ok || result.job.state === "done") {
            setMessage("Roomba prête : le Wi-Fi et le contrôle local sont vérifiés.");
          } else {
            setMessage(null);
          }
          void load();
        }
      } catch (exc) {
        if (cancelled) return;
        setError(errorMessage(exc));
        setJob(null);
      }
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [job?.state, load]);

  async function runScan() {
    setBusy("scan");
    setError(null);
    setMessage(null);
    setPlan(null);
    try {
      const result = await api.roombaScan();
      setScan(result);
      setStatus((previous) =>
        previous
          ? { ...previous, devices: result.devices || [], last_scan_at: Date.now() / 1000 }
          : previous,
      );
      const count = result.count ?? result.devices?.length ?? 0;
      setMessage(
        count > 0
          ? `${count} Roomba détectée${count > 1 ? "s" : ""} sur le réseau local.`
          : "Aucune Roomba détectée pour l'instant. Vérifiez qu'elle est allumée sur sa base, puis suivez les étapes ci-dessous.",
      );
    } catch (exc) {
      setError(errorMessage(exc));
    } finally {
      setBusy(null);
    }
  }

  async function runPlan() {
    setBusy("plan");
    setError(null);
    setMessage(null);
    try {
      const result = await api.roombaPlan(ssid.trim() ? { ssid: ssid.trim() } : {});
      setPlan(result);
    } catch (exc) {
      setError(errorMessage(exc));
    } finally {
      setBusy(null);
    }
  }

  async function startOnboarding(event: FormEvent) {
    event.preventDefault();
    if (!confirm || !ssid.trim() || psk.length < 8) return;
    setBusy("onboarding");
    setError(null);
    setMessage(null);
    try {
      const result = await api.roombaStart({
        confirm: true,
        ssid: ssid.trim(),
        psk,
        password_encoding: encoding,
      });
      setJob({
        id: result.job_id,
        state: result.state || "running",
        progress: 0,
        message: "Mise en service lancée.",
      });
      setConfirm(false);
      setMessage(
        "Mise en service lancée. La box peut basculer quelques instants sur le réseau de la Roomba ; gardez Ethernet branché si possible.",
      );
    } catch (exc) {
      setError(errorMessage(exc));
    } finally {
      setPsk("");
      setBusy(null);
    }
  }

  const running = job?.state === "running" || status?.job?.state === "running";
  const devices = scan?.devices ?? status?.devices ?? [];
  const credentials = status?.credentials ?? [];
  const activePlan = plan;
  const planUnsupported = activePlan?.state === "unsupported";
  const jobReport = job?.report || null;

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15 }}
      className="surface mt-5 p-6"
      aria-labelledby="roomba-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="roomba-title" className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <Radar size={18} aria-hidden="true" className="text-brand-600 dark:text-brand-300" />
            Aspirateur Roomba
          </h2>
          <p className="mt-1 max-w-3xl text-xs text-ink-faint">
            La box détecte le modèle sur le réseau local et prépare la Roomba en trois étapes.
            L'action physique se limite au mode configuration (HOME+SPOT ou DOCK+SPOT) si la
            Roomba n'est pas déjà connectée au Wi-Fi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading || busy !== null}
          className="inline-flex items-center gap-2 rounded-pill border border-slate-900/10 bg-white/80 px-4 py-2 text-sm font-medium transition hover:-translate-y-0.5 disabled:opacity-60 dark:border-white/10 dark:bg-white/5"
        >
          {loading ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw size={15} aria-hidden="true" />
          )}
          Rafraîchir
        </button>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="mt-4 flex items-start gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {message}
        </p>
      ) : null}

      {credentials.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-slate-900/10 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <p className="text-xs font-medium text-ink-soft dark:text-slate-300">
            Roomba déjà configurée{credentials.length > 1 ? "s" : ""} sur la box
          </p>
          <ul className="mt-2 space-y-1 text-xs text-ink-faint">
            {credentials.map((item) => (
              <li key={item.blid}>
                <strong className="text-ink dark:text-slate-200">{item.name || "Roomba"}</strong>
                {item.model ? ` — ${item.model}` : ""}
                {item.ip ? ` — ${item.ip}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runScan()}
          disabled={busy !== null || running}
          className="inline-flex items-center gap-2 rounded-pill bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:-translate-y-0.5 disabled:opacity-60"
        >
          {busy === "scan" ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <Radar size={15} aria-hidden="true" />
          )}
          {busy === "scan" ? "Recherche…" : "Chercher sur le réseau"}
        </button>
        <button
          type="button"
          onClick={() => void runPlan()}
          disabled={busy !== null || running}
          className="inline-flex items-center gap-2 rounded-pill border border-slate-900/10 px-4 py-2 text-sm font-medium transition hover:bg-white disabled:opacity-60 dark:border-white/10 dark:hover:bg-white/10"
        >
          {busy === "plan" ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <Wifi size={15} aria-hidden="true" />
          )}
          {busy === "plan" ? "Préparation…" : "Préparer la connexion"}
        </button>
      </div>

      {devices.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {devices.map((device) => (
            <li
              key={device.id || device.ip || device.blid || device.name}
              className="rounded-2xl border border-slate-900/10 bg-white/60 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <DeviceSummary device={device} />
              {device.firmware ? (
                <p className="mt-1 text-[11px] text-ink-faint">firmware {device.firmware}</p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {scan && scan.notes && scan.notes.length > 0 && devices.length === 0 ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-ink-faint">
          {scan.notes.slice(0, 4).map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      {activePlan && !jobReport ? <ReportBlock report={activePlan} /> : null}

      {job ? (
        <div className="mt-4 rounded-2xl border border-slate-900/10 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${stateTone(job.state)}`}>
              {STATE_LABELS[job.state] || job.state}
            </span>
            <span className="font-mono text-xs text-ink-faint">{job.progress ?? 0} %</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={Math.round(job.progress ?? 0)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progression de la mise en service Roomba"
            className="mt-3 h-2 w-full overflow-hidden rounded-pill bg-slate-200 dark:bg-white/10"
          >
            <div
              className="h-full rounded-pill bg-brand-600 transition-[width] duration-500"
              style={{ width: `${Math.min(100, Math.max(0, job.progress ?? 0))}%` }}
            />
          </div>
          {job.message ? <p className="mt-2 text-sm">{job.message}</p> : null}
          {job.action_required ? (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{job.action_required}</span>
            </p>
          ) : null}
          {jobReport ? <ReportBlock report={jobReport} /> : null}
        </div>
      ) : null}

      {!planUnsupported ? (
        <form onSubmit={(event) => void startOnboarding(event)} className="mt-5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="roomba-ssid"
                className="block text-xs font-medium text-ink-soft dark:text-slate-300"
              >
                Wi-Fi maison (2,4 GHz)
              </label>
              <input
                id="roomba-ssid"
                value={ssid}
                onChange={(event) => setSsid(event.target.value)}
                disabled={busy !== null || running}
                autoComplete="off"
                maxLength={32}
                className="w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04]"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="roomba-psk"
                className="block text-xs font-medium text-ink-soft dark:text-slate-300"
              >
                Mot de passe du Wi-Fi
              </label>
              <input
                id="roomba-psk"
                type="password"
                autoComplete="new-password"
                value={psk}
                onChange={(event) => setPsk(event.target.value)}
                disabled={busy !== null || running}
                className="w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04]"
              />
            </div>
          </div>
          <p className="text-xs text-ink-faint">
            Le mot de passe reste en mémoire le temps de l'opération, n'est jamais journalisé ni
            renvoyé au navigateur, et la box revient automatiquement sur votre Wi-Fi maison.
            Gardez Ethernet branché si possible.
          </p>

          <details className="text-xs text-ink-faint">
            <summary className="cursor-pointer select-none font-medium">
              Options avancées
            </summary>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label htmlFor="roomba-encoding" className="text-xs">
                Encodage du mot de passe Wi-Fi
              </label>
              <select
                id="roomba-encoding"
                value={encoding}
                onChange={(event) => setEncoding(event.target.value as "auto" | "plain" | "hex")}
                disabled={busy !== null || running}
                className="rounded-xl border border-slate-900/10 bg-white/80 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-white/[0.04]"
              >
                <option value="auto">Automatique (recommandé)</option>
                <option value="plain">Clair (dépannage)</option>
                <option value="hex">Hexadécimal (dépannage)</option>
              </select>
            </div>
          </details>

          <label className="flex items-start gap-2 text-xs text-ink-soft dark:text-slate-300">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(event) => setConfirm(event.target.checked)}
              disabled={busy !== null || running}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span>
              Je confirme la mise en service : la box peut interrompre brièvement son Wi-Fi pour
              rejoindre le réseau de configuration de la Roomba, puis revenir sur le Wi-Fi maison.
            </span>
          </label>

          <button
            type="submit"
            disabled={busy !== null || running || !confirm || !ssid.trim() || psk.length < 8}
            className="inline-flex items-center gap-2 rounded-pill bg-gradient-to-r from-brand-600 to-lagoon-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lift transition hover:-translate-y-0.5 disabled:opacity-60"
          >
            {busy === "onboarding" || running ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <Wifi size={15} aria-hidden="true" />
            )}
            {running ? "Mise en service en cours…" : "Configurer la Roomba"}
          </button>
        </form>
      ) : null}

      <details className="mt-5 rounded-2xl border border-slate-900/10 bg-white/60 px-4 py-3 text-xs text-ink-soft dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
        <summary className="cursor-pointer select-none text-sm font-medium text-ink dark:text-slate-100">
          Ce que fait la box, et ce que vous devez faire
        </summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5">
          <li>Posez la Roomba sur sa base, allumée, et vérifiez qu'elle est sur le même réseau que la box.</li>
          <li>
            Cliquez sur « Chercher sur le réseau ». Si elle est déjà connectée au Wi-Fi, la box la
            trouve seule et affiche son modèle.
          </li>
          <li>
            Si elle n'apparaît pas : passez-la en mode configuration en maintenant HOME+SPOT (ou
            DOCK+SPOT sur les modèles sans HOME) jusqu'à la mélodie et au voyant Wi-Fi clignotant,
            puis relancez la recherche, préparez la connexion et confirmez avec le Wi-Fi maison
            2,4 GHz. La box bascule sur le réseau de la Roomba, configure le mot de passe local et
            le Wi-Fi, revient sur votre réseau et vérifie la connexion.
          </li>
        </ol>
        <p className="mt-2">
          Les modèles Matter-first (protocole v4) ne sont pas pris en charge par cette méthode ;
          la box l'indique clairement sans rien modifier.
        </p>
      </details>
    </motion.section>
  );
}
