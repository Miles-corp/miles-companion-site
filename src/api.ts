import type {
  AccessEntry,
  Account,
  Applet,
  AuditEvent,
  Device,
  Me,
  MemoryItem,
  Mission,
  ProviderInfo,
  ProviderStatus,
  Routine,
  SensorSnapshot,
  UpdateStatus,
} from "./types";

// Le site peut être publié ailleurs que sur la box (Netlify) : l'API est alors
// servie par un tunnel HTTPS vers le Companion. VITE_API_BASE est défini au
// build (Netlify) ; sans lui, le site parle au Companion local.
const RAW_BASE = String((import.meta as { env?: Record<string, string> }).env?.VITE_API_BASE || "")
  .trim()
  .replace(/\/+$/, "");
const BASE = RAW_BASE ? `${RAW_BASE}/api/companion` : "/api/companion";
const CROSS_ORIGIN = Boolean(RAW_BASE);
const CSRF_KEY = "miles_companion_csrf";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

export function setCsrf(token: string): void {
  if (token) sessionStorage.setItem(CSRF_KEY, token);
}

export function clearCsrf(): void {
  sessionStorage.removeItem(CSRF_KEY);
}

function csrf(): string {
  return sessionStorage.getItem(CSRF_KEY) || "";
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; csrf?: boolean } = {},
): Promise<T> {
  const method = options.method || "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.csrf !== false && method !== "GET") headers["X-CSRF-Token"] = csrf();
  if (CROSS_ORIGIN) headers["ngrok-skip-browser-warning"] = "1";

  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method,
      credentials: CROSS_ORIGIN ? "include" : "same-origin",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, "Serveur local injoignable.");
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: "Réponse illisible du serveur." };
    }
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error?: unknown }).error || `HTTP ${response.status}`)
        : `HTTP ${response.status}`;
    throw new ApiError(response.status, message);
  }
  return payload as T;
}

export const api = {
  me: () => request<Me>("/me"),
  gateStatus: () =>
    request<{ required: boolean; box_name?: string; box_id?: string }>("/gate"),
  gateEnter: (code: string) =>
    request<{ ok: boolean }>("/gate", {
      method: "POST",
      body: { code },
      csrf: false,
    }),
  login: async (username: string, password: string) => {
    const result = await request<{ account: Account; csrf_token: string }>("/auth/login", {
      method: "POST",
      body: { username, password },
      csrf: false,
    });
    setCsrf(result.csrf_token);
    return result;
  },
  bootstrapStatus: () =>
    request<{ needs_admin: boolean; can_bootstrap: boolean }>("/auth/bootstrap"),
  bootstrap: async (username: string, password: string) => {
    const result = await request<{ account: Account; csrf_token: string }>("/auth/bootstrap", {
      method: "POST",
      body: { username, password },
      csrf: false,
    });
    setCsrf(result.csrf_token);
    return result;
  },
  logout: async () => {
    await request<{ ok: boolean }>("/auth/logout", { method: "POST", body: {} });
    clearCsrf();
  },
  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>("/password", {
      method: "POST",
      body: { current_password, new_password },
    }),
  setDevMode: (enabled: boolean) =>
    request<{ ok: boolean; preferences: { dev_mode: boolean } }>("/dev-mode", {
      method: "POST",
      body: { enabled },
    }),
  setTheme: (theme: "light" | "dark") =>
    request<{ ok: boolean; preferences: { theme: string } }>("/theme", {
      method: "POST",
      body: { theme },
    }),
  sensors: () => request<SensorSnapshot>("/sensors"),
  applets: () => request<{ applets: Applet[] }>("/applets"),
  status: () =>
    request<{
      provider: ProviderStatus;
      miles: Record<string, unknown> | null;
      box: { available: boolean; reason?: string };
    }>("/status"),
  // MILES absent n'est pas une panne du site : le serveur répond 503 avec
  // `available: false`, et les pages affichent alors l'explication prévue
  // plutôt qu'une erreur avec un « Réessayer » qui ne peut pas aboutir.
  missions: async () => {
    try {
      return await request<{ available: boolean; missions?: Mission[]; error?: string }>(
        "/missions",
      );
    } catch (exc) {
      if (exc instanceof ApiError && exc.status === 503) {
        return { available: false, missions: [], error: exc.message };
      }
      throw exc;
    }
  },
  mission: (id: string) =>
    request<{ available: boolean; mission?: Mission; error?: string }>(`/missions/${id}`),
  memory: async () => {
    try {
      return await request<{ available: boolean; memories?: MemoryItem[]; error?: string }>(
        "/memory",
      );
    } catch (exc) {
      if (exc instanceof ApiError && exc.status === 503) {
        return { available: false, memories: [], error: exc.message };
      }
      throw exc;
    }
  },
  routines: () => request<{ routines: Routine[] }>("/routines"),
  pair: (token: string, label: string) =>
    request<{ ok: boolean; box: { id: string; name: string }; device: Device }>("/pair", {
      method: "POST",
      body: { token, label },
      csrf: false,
    }),
  devices: () => request<{ devices: Device[] }>("/devices"),
  revokeDevice: (id: string) =>
    request<{ ok: boolean }>(`/devices/${id}`, { method: "DELETE" }),
  createRoutine: (name: string, objective: string) =>
    request<{ id: string }>("/routines", { method: "POST", body: { name, objective } }),
  deleteRoutine: (id: string) =>
    request<{ ok: boolean }>(`/routines/${id}`, { method: "DELETE" }),
  providers: () =>
    request<{ providers: ProviderInfo[]; status: ProviderStatus }>("/providers"),
  message: (message: string) =>
    request<{ response?: string; error?: string }>("/message", {
      method: "POST",
      body: { message },
    }),
  journal: () => request<{ events: AuditEvent[] }>("/journal"),
  accessLog: () => request<{ entries: AccessEntry[] }>("/access-log"),
  devSystem: () =>
    request<{
      logs: {
        available: boolean;
        source?: string | null;
        reason?: string;
        content: string;
      };
      commands: { id: string; label: string }[];
    }>("/dev/system"),
  devNetwork: () =>
    request<{
      available: boolean;
      interfaces: { name: string; address: string }[];
      devices?: { device: string; type: string; state: string; connection: string }[];
      wifi: {
        available: boolean;
        reason?: string;
        networks?: { ssid: string; signal: string; security: string }[];
      };
    }>("/dev/network"),
  devData: () =>
    request<{
      available: boolean;
      reason?: string;
      total_bytes?: number;
      files: { name: string; bytes: number }[];
    }>("/dev/data"),
  devCommand: (command: string) =>
    request<{
      ok: boolean;
      command: string;
      output?: string;
      error?: string;
      exit_code?: number;
    }>("/dev/command", { method: "POST", body: { command } }),
  wifiStatus: () =>
    request<{ ok: boolean; status: Record<string, unknown> }>("/wifi/status"),
  wifiScan: () =>
    request<{ ok: boolean; networks: unknown[] }>("/wifi/scan", {
      method: "POST",
      body: {},
    }),
  wifiConnect: (ssid: string, psk: string, key_mgmt: string) =>
    request<{ ok: boolean; status: Record<string, unknown> }>("/wifi/connect", {
      method: "POST",
      body: { ssid, psk, key_mgmt },
    }),
  wifiDisconnect: () =>
    request<{ ok: boolean; status: Record<string, unknown> }>("/wifi/disconnect", {
      method: "POST",
      body: {},
    }),
  tunnelStatus: () =>
    request<{
      service: string;
      active: boolean;
      configured: boolean;
      provider: string;
      domain: string;
      token_set: boolean;
      installed: boolean;
    }>("/tunnel/status"),
  tunnelSet: (provider: string, domain: string, token: string) =>
    request<{
      service: string;
      active: boolean;
      configured: boolean;
      provider: string;
      domain: string;
      token_set: boolean;
      installed: boolean;
    }>("/tunnel/set", { method: "POST", body: { provider, domain, token } }),
  tunnelAction: (action: "start" | "stop" | "restart") =>
    request<{
      service: string;
      active: boolean;
      configured: boolean;
      provider: string;
      domain: string;
      token_set: boolean;
      installed: boolean;
    }>(`/tunnel/${action}`, { method: "POST", body: {} }),
  updatesStatus: () => request<UpdateStatus>("/updates/status"),
  updatesCheck: () =>
    request<UpdateStatus>("/updates/check", { method: "POST", body: {} }),
  updatesApply: () =>
    request<UpdateStatus>("/updates/apply", { method: "POST", body: {} }),
  updatesRollback: () =>
    request<UpdateStatus>("/updates/rollback", { method: "POST", body: {} }),
  updatesSystemStatus: () =>
    request<{
      installed: string;
      previous?: string | null;
      available?: { version?: string } | null;
      pending_reboot?: { version?: string; slot?: string } | null;
      last_result?: { action?: string; version?: string; outcome?: string } | null;
    }>("/updates/system/status"),
  voiceStatus: () =>
    request<{
      available: boolean;
      stt: boolean;
      tts: boolean;
      stt_engine?: string;
      tts_engine?: string;
      max_seconds?: number;
    }>("/voice/status"),
  voiceTranscribe: (audio_base64: string) =>
    request<{ ok: boolean; text?: string; error?: string }>("/voice/transcribe", {
      method: "POST",
      body: { audio_base64 },
    }),
  voiceSynthesize: (text: string) =>
    request<{ ok: boolean; mime?: string; audio_base64?: string; error?: string }>(
      "/voice/synthesize",
      { method: "POST", body: { text } },
    ),
  accounts: () => request<{ accounts: Account[] }>("/accounts"),
  createAccount: (data: {
    username: string;
    password: string;
    role: string;
    display_name: string;
  }) => request<{ account: Account }>("/accounts", { method: "POST", body: data }),
  updateAccount: (id: string, data: Record<string, unknown>) =>
    request<{ account: Account }>(`/accounts/${id}`, { method: "PATCH", body: data }),
  deleteAccount: (id: string) =>
    request<{ ok: boolean }>(`/accounts/${id}`, { method: "DELETE" }),
  prepare: (action: string, payload: Record<string, unknown>) =>
    request<{ token: string; expires_at: number; confirmation: string }>("/actions/prepare", {
      method: "POST",
      body: { action, payload },
    }),
  execute: (token: string, payload: Record<string, unknown>) =>
    request<{ ok: boolean; result: unknown }>("/actions/execute", {
      method: "POST",
      body: { token, payload },
    }),
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Erreur inconnue.";
}

/**
 * Le Companion répond-il ? Sert à distinguer « box éteinte » d'une vraie
 * erreur d'API : le site public reste utilisable, mais n'affiche aucune
 * donnée réelle quand la box est absente.
 */
export async function probeBackend(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    const headers: Record<string, string> = { Accept: "application/json" };
    if (CROSS_ORIGIN) headers["ngrok-skip-browser-warning"] = "1";
    const response = await fetch(`${BASE}/gate`, {
      headers,
      signal: controller.signal,
      credentials: CROSS_ORIGIN ? "include" : "same-origin",
    });
    window.clearTimeout(timer);
    return response.ok;
  } catch {
    return false;
  }
}