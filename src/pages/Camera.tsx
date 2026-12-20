import { useCallback, useEffect, useState } from "react";
import { Camera, Download, Loader2, RefreshCw, ShieldAlert, Trash2, Video } from "lucide-react";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { useToast } from "../toast";

type CameraStatus = {
  enabled: boolean;
  running: boolean;
  recording: boolean;
  live_ready: boolean;
  retention_days: number;
  sensitivity: string;
  audio_enabled: boolean;
  clip_seconds: number;
  clip_count: number;
  storage_bytes: number;
  last_motion_at?: number | null;
  available: boolean;
  privacy: string;
};

type Clip = {
  id: string;
  started_at?: number;
  created_at?: string;
  duration?: number;
  size?: number;
  audio?: boolean;
};

export function CameraPage() {
  const { me } = useAuth();
  const toast = useToast();
  const admin = me?.account.role === "admin";
  const [status, setStatus] = useState<CameraStatus | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retention, setRetention] = useState(3);
  const [sensitivity, setSensitivity] = useState("medium");
  const [audio, setAudio] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    try {
      const next = await api.cameraStatus();
      setStatus(next);
      setRetention(next.retention_days);
      setSensitivity(next.sensitivity);
      setAudio(next.audio_enabled);
      const list = await api.cameraClips();
      setClips(list.clips || []);
    } catch (exc) {
      setError(errorMessage(exc));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(settings: Record<string, unknown>, label: string) {
    setBusy(label);
    try {
      await api.cameraSettings(settings);
      toast.show(label === "toggle" ? (settings.enabled ? "Caméra activée (opt-in)." : "Caméra désactivée.") : "Réglages caméra enregistrés.", "ok");
      await load();
    } catch (exc) {
      toast.show(errorMessage(exc), "error");
    } finally {
      setBusy(null);
    }
  }

  async function removeClip(id: string) {
    setBusy("clip-" + id);
    try {
      await api.cameraDeleteClip(id);
      await load();
    } catch (exc) {
      toast.show(errorMessage(exc), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">Caméra</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Surveillance & direct</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-soft dark:text-slate-400">
            Désactivée par défaut. Une fois activée par un administrateur, la caméra détecte les mouvements, enregistre des clips vidéo avec audio, conservés {status?.retention_days ?? 3} jours et téléchargeables depuis ton compte. Aucun lien public.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-slate-900/10 bg-white/70 px-4 text-sm dark:border-white/10 dark:bg-white/5">
          <RefreshCw size={15} aria-hidden="true" /> Actualiser
        </button>
      </header>

      {error ? <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">{error}</p> : null}

      <section className="surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={`grid h-10 w-10 place-items-center rounded-2xl ${status?.enabled ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-300"}`}>
              <Camera size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-bold">État de la caméra</h2>
              <p className="text-sm text-ink-soft dark:text-slate-400">
                {status ? (status.enabled ? (status.running ? (status.recording ? "Active — enregistrement en cours" : "Active — surveillance") : "Activée mais worker arrêté") : "Désactivée") : "Chargement…"}
              </p>
            </div>
          </div>
          {admin ? (
            <button
              type="button"
              disabled={busy === "toggle"}
              onClick={() => void save({ enabled: !status?.enabled }, "toggle")}
              className={`inline-flex min-h-11 items-center gap-2 rounded-pill px-4 text-sm font-semibold text-white disabled:opacity-60 ${status?.enabled ? "bg-rose-600" : "bg-brand-600"}`}
            >
              {busy === "toggle" ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
              {status?.enabled ? "Désactiver la caméra" : "Activer la caméra (opt-in)"}
            </button>
          ) : null}
        </div>
        {status && !status.available && status.enabled ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300"><ShieldAlert size={15} aria-hidden="true" /> Moteur caméra non installé sur la box.</p>
        ) : null}
        {status?.enabled && status.running ? (
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-900/10 bg-black dark:border-white/10">
            <img src={api.cameraLiveUrl()} alt="Flux caméra en direct" className="max-h-[420px] w-full object-contain" />
          </div>
        ) : null}
        {status?.enabled ? <p className="mt-3 text-xs text-ink-faint">La LED de la caméra et cet indicateur signalent l'utilisation. Audio enregistré avec les clips : {status.audio_enabled ? "oui" : "non"}.</p> : null}
      </section>

      {admin ? (
        <section className="surface p-5 sm:p-6">
          <h2 className="text-lg font-bold">Réglages (administrateur)</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              <span className="mb-1 block text-xs text-ink-faint">Rétention (jours, 1–30)</span>
              <input type="number" min={1} max={30} value={retention} onChange={(e) => setRetention(Number(e.target.value))} className="min-h-11 w-full rounded-2xl border border-slate-900/10 bg-white/80 px-3 dark:border-white/10 dark:bg-white/5" />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs text-ink-faint">Sensibilité mouvement</span>
              <select value={sensitivity} onChange={(e) => setSensitivity(e.target.value)} className="min-h-11 w-full rounded-2xl border border-slate-900/10 bg-white/80 px-3 dark:border-white/10 dark:bg-white/5">
                <option value="low">Faible</option>
                <option value="medium">Moyenne</option>
                <option value="high">Élevée</option>
              </select>
            </label>
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} /> Enregistrer l'audio avec les clips
            </label>
          </div>
          <button type="button" disabled={busy === "save"} onClick={() => void save({ retention_days: retention, sensitivity, audio_enabled: audio }, "save")} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-pill bg-brand-600 px-4 text-sm font-semibold text-white disabled:opacity-60">
            {busy === "save" ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
            Enregistrer les réglages
          </button>
        </section>
      ) : null}

      <section className="surface p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Video size={18} aria-hidden="true" /> Clips ({clips.length})</h2>
        {clips.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft dark:text-slate-400">Aucun clip pour l'instant.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {clips.map((clip) => (
              <div key={clip.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-900/5 bg-white/60 px-4 py-2.5 text-sm dark:border-white/5 dark:bg-white/[0.03]">
                <span>
                  <strong>{clip.created_at || clip.id}</strong> · {clip.duration || 0}s · {Math.round((clip.size || 0) / 1024)} Ko {clip.audio ? "· audio" : ""}
                </span>
                <span className="flex items-center gap-2">
                  <a href={api.cameraClipUrl(clip.id)} className="inline-flex items-center gap-1.5 rounded-pill border border-slate-900/10 px-3 py-1.5 text-xs dark:border-white/10">
                    <Download size={13} aria-hidden="true" /> Télécharger
                  </a>
                  {admin ? (
                    <button type="button" onClick={() => void removeClip(clip.id)} disabled={busy === "clip-" + clip.id} className="inline-flex items-center gap-1.5 rounded-pill border border-rose-300/40 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-200">
                      <Trash2 size={13} aria-hidden="true" /> Supprimer
                    </button>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
