import { api } from "../api";

const STORAGE_KEY = "miles_notifications_enabled";
const SEEN_KEY = "miles_notifications_seen";
const POLL_MS = 30000;

export type UpdateSnapshot = {
  installed?: string;
  available?: string | null;
  pending?: string | null;
  lastOutcome?: string | null;
};

export type NotificationMessage = {
  title: string;
  body: string;
  tag: string;
};

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notificationsEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function notificationsActive(): boolean {
  return (
    notificationsSupported() &&
    notificationsEnabled() &&
    Notification.permission === "granted"
  );
}

export async function enableNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  let result: NotificationPermission = Notification.permission;
  if (result !== "granted") {
    try {
      result = await Notification.requestPermission();
    } catch {
      return false;
    }
  }
  if (result !== "granted") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* stockage indisponible : l'autorisation reste valable pour la session */
  }
  return true;
}

export function disableNotifications(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, "0");
  } catch {
    /* ignore */
  }
}

export async function showLocalNotification(message: NotificationMessage): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && "showNotification" in registration) {
        await registration.showNotification(message.title, {
          body: message.body,
          tag: message.tag,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
        });
        return;
      }
    }
  } catch {
    /* repli ci-dessous */
  }
  try {
    new Notification(message.title, {
      body: message.body,
      tag: message.tag,
      icon: "/icons/icon-192.png",
    });
  } catch {
    /* notification refusée : le journal reste disponible */
  }
}

/** Décrit les notifications à émettre entre deux états de mise à jour. */
export function describeUpdateChanges(
  previous: UpdateSnapshot | null,
  next: UpdateSnapshot,
  label: string,
  keyPrefix: string,
): { messages: NotificationMessage[]; snapshot: UpdateSnapshot } {
  const messages: NotificationMessage[] = [];
  if (next.available && next.available !== previous?.available) {
    messages.push({
      title: `${label} : mise à jour disponible`,
      body: `Version ${next.available} prête (installée : ${next.installed || "inconnue"}).`,
      tag: `${keyPrefix}-available-${next.available}`,
    });
  }
  if (
    previous?.installed &&
    next.installed &&
    previous.installed !== next.installed
  ) {
    messages.push({
      title: `${label} : mise à jour installée`,
      body: `Version ${next.installed} active sur la box.`,
      tag: `${keyPrefix}-installed-${next.installed}`,
    });
  }
  if (next.pending && next.pending !== previous?.pending) {
    messages.push({
      title: `${label} : redémarrage en attente`,
      body: `Version ${next.pending} installée — redémarrage planifié.`,
      tag: `${keyPrefix}-pending-${next.pending}`,
    });
  }
  if (
    next.lastOutcome === "updated" &&
    previous?.lastOutcome !== "updated" &&
    previous?.installed &&
    next.installed === previous.installed
  ) {
    messages.push({
      title: `${label} : mise à jour terminée`,
      body: `Version ${next.installed || "?"} active.`,
      tag: `${keyPrefix}-updated-${next.installed || "?"}`,
    });
  }
  return {
    messages,
    snapshot: {
      installed: next.installed || previous?.installed,
      available: next.available ?? null,
      pending: next.pending ?? null,
      lastOutcome: next.lastOutcome ?? null,
    },
  };
}

type SeenState = {
  updates?: UpdateSnapshot;
  system?: UpdateSnapshot;
  missions?: Record<string, string>;
};

function loadSeen(): SeenState {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SeenState;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveSeen(state: SeenState): void {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

async function pollOnce(seen: SeenState): Promise<void> {
  const messages: NotificationMessage[] = [];

  try {
    const status = await api.updatesStatus();
    const result = describeUpdateChanges(
      seen.updates || null,
      {
        installed: status.installed,
        available: status.available?.version || null,
        lastOutcome: status.last_result?.outcome || null,
      },
      "MILES",
      "app",
    );
    messages.push(...result.messages);
    seen.updates = result.snapshot;
  } catch {
    /* helper absent ou non administrateur */
  }

  try {
    const status = await api.updatesSystemStatus();
    const available = (status as unknown as { available?: { version?: string } | null }).available;
    const pending = (status as unknown as { pending_reboot?: { version?: string } | null }).pending_reboot;
    const result = describeUpdateChanges(
      seen.system || null,
      {
        installed: status.installed,
        available: available?.version || null,
        pending: pending?.version || null,
        lastOutcome: status.last_result?.outcome || null,
      },
      "Système MILES",
      "system",
    );
    messages.push(...result.messages);
    seen.system = result.snapshot;
  } catch {
    /* système A/B non disponible */
  }

  try {
    const res = await api.missions();
    const missions = Array.isArray(res.missions) ? res.missions : [];
    const previous = seen.missions || {};
    const current: Record<string, string> = {};
    for (const mission of missions) {
      current[mission.mission_id] = mission.state;
      const before = previous[mission.mission_id];
      if (before && before !== mission.state && (mission.state === "completed" || mission.state === "failed")) {
        const objective = (mission.objective || "").slice(0, 140);
        messages.push({
          title: mission.state === "completed" ? "Mission terminée" : "Mission en échec",
          body: objective || `Mission ${mission.mission_id}`,
          tag: `mission-${mission.mission_id}-${mission.state}`,
        });
      }
    }
    seen.missions = current;
  } catch {
    /* MILES absent */
  }

  for (const message of messages) {
    await showLocalNotification(message);
  }
}

/** Démarre l'écoute des changements (missions, mises à jour) tant que l'onglet est ouvert. */
export function startNotificationWatcher(): () => void {
  if (!notificationsActive()) return () => undefined;
  const seen = loadSeen();
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    if (!notificationsActive()) return;
    await pollOnce(seen);
    saveSeen(seen);
  };
  void tick();
  const timer = window.setInterval(() => void tick(), POLL_MS);
  const onVisible = () => {
    if (document.visibilityState === "visible") void tick();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    saveSeen(seen);
  };
}
