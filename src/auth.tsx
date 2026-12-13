import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api, clearCsrf, errorMessage, probeBackend, setCsrf } from "./api";
import type { Me } from "./types";
import { resolveTheme } from "./theme";

interface AuthValue {
  me: Me | null;
  loading: boolean;
  error: string | null;
  gateRequired: boolean;
  backendDown: boolean;
  submitGate: (code: string) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setDevMode: (enabled: boolean) => Promise<void>;
  setTheme: (theme: "light" | "dark") => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

// La copie publique n'a pas de box : aucune route /api/companion n'existe
// derriere elle. Sonder l'authentification y produirait un 404 dans la
// console et un aller-retour reseau inutile au chargement de la page.
const PUBLIC_COPY = import.meta.env.VITE_PUBLIC_COPY === "1";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gateRequired, setGateRequired] = useState(false);
  const [backendDown, setBackendDown] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const value = await api.me();
      setCsrf(value.csrf_token);
      setMe(value);
      setError(null);
    } catch {
      clearCsrf();
      setMe(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    await loadMe();
  }, [loadMe]);

  useEffect(() => {
    if (PUBLIC_COPY) {
      setLoading(false);
      return;
    }
    let alive = true;
    (async () => {
      const online = await probeBackend();
      if (!alive) return;
      if (!online) {
        setBackendDown(true);
        setMe(null);
        setLoading(false);
        return;
      }
      try {
        const gate = await api.gateStatus();
        if (!alive) return;
        if (gate.required) {
          setGateRequired(true);
          return;
        }
        try {
          const value = await api.me();
          if (!alive) return;
          setCsrf(value.csrf_token);
          setMe(value);
        } catch {
          if (alive) setMe(null);
        }
      } catch {
        if (alive) setMe(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const submitGate = useCallback(
    async (code: string) => {
      await api.gateEnter(code);
      setGateRequired(false);
      await loadMe();
    },
    [loadMe],
  );

  const login = useCallback(async (username: string, password: string) => {
    setError(null);
    try {
      await api.login(username, password);
      const value = await api.me();
      setMe(value);
    } catch (exc) {
      setError(errorMessage(exc));
      throw exc;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setMe(null);
    }
  }, []);

  const setDevMode = useCallback(async (enabled: boolean) => {
    await api.setDevMode(enabled);
    setMe((current) =>
      current
        ? { ...current, preferences: { ...current.preferences, dev_mode: enabled } }
        : current,
    );
  }, []);

  const setTheme = useCallback(async (theme: "light" | "dark") => {
    await api.setTheme(theme);
    setMe((current) =>
      current
        ? { ...current, preferences: { ...current.preferences, theme } }
        : current,
    );
  }, []);

  // Le thème suit la préférence du compte ; « auto » suit le système.
  useEffect(() => {
    const preference = me?.preferences.theme;
    const apply = () => {
      const resolved = resolveTheme(preference);
      document.documentElement.dataset.theme = resolved;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", resolved === "dark" ? "#0a0d12" : "#f5f7fa");
    };
    apply();
    if (preference !== "light" && preference !== "dark") {
      const media = window.matchMedia("(prefers-color-scheme: dark)");
      media.addEventListener("change", apply);
      return () => media.removeEventListener("change", apply);
    }
    return undefined;
  }, [me?.preferences.theme]);

  const value = useMemo(
    () => ({
      me,
      loading,
      error,
      gateRequired,
      backendDown,
      submitGate,
      login,
      logout,
      refresh,
      setDevMode,
      setTheme,
    }),
    [me, loading, error, gateRequired, backendDown, submitGate, login, logout, refresh, setDevMode, setTheme],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return value;
}
