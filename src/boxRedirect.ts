/**
 * Bascule vers la box quand elle est joignable.
 *
 * Le site est publié sur Netlify (repli) et servi par la box via un tunnel.
 * Au chargement, si `VITE_BOX_URL` est défini et que la box répond, on ouvre
 * la même page depuis la box : le site n'est alors plus hébergé par Netlify.
 * Transition : voile court puis redirection (aucun clignotement de contenu).
 */

const RAW_BOX = String((import.meta as { env?: Record<string, string> }).env?.VITE_BOX_URL || "")
  .trim()
  .replace(/\/+$/, "");

const PROBE_TIMEOUT_MS = 2500;
const OVERLAY_MS = 320;

function showTransition(): void {
  if (document.getElementById("box-switch")) return;
  const overlay = document.createElement("div");
  overlay.id = "box-switch";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-live", "polite");
  overlay.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:9999",
    "display:grid",
    "place-items:center",
    "background:rgba(246,247,251,.92)",
    "backdrop-filter:blur(6px)",
    "font:500 14px/1.4 system-ui,sans-serif",
    "color:#0b1020",
    "opacity:0",
    "transition:opacity 220ms cubic-bezier(0.2,0,0,1)",
  ].join(";");
  overlay.textContent = "Ouverture depuis la box…";
  document.body.appendChild(overlay);
  requestAnimationFrame(() => {
    overlay.style.opacity = "1";
  });
}

export async function redirectToBoxIfAvailable(): Promise<boolean> {
  if (!RAW_BOX) return false;
  if (window.location.origin === RAW_BOX) return false;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    const response = await fetch(`${RAW_BOX}/api/companion/health`, {
      signal: controller.signal,
      headers: { Accept: "application/json", "ngrok-skip-browser-warning": "1" },
      credentials: "omit",
    });
    window.clearTimeout(timer);
    if (!response.ok) return false;
  } catch {
    return false;
  }

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.location.replace(
      RAW_BOX + window.location.pathname + window.location.search + window.location.hash,
    );
    return true;
  }

  showTransition();
  window.setTimeout(() => {
    window.location.replace(
      RAW_BOX + window.location.pathname + window.location.search + window.location.hash,
    );
  }, OVERLAY_MS);
  return true;
}
