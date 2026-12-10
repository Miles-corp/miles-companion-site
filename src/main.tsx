import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { registerServiceWorker } from "./pwa";
import { redirectToBoxIfAvailable } from "./boxRedirect";
import "./index.css";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Élément #root absent");

// Le CSS applicatif est chargé en media=print (voir vite.config.ts) : on
// l'active tout de suite, et on ne retire le splash qu'une fois le style prêt.
const asyncLinks = Array.from(
  document.querySelectorAll<HTMLLinkElement>("link[data-async-css]"),
);
for (const link of asyncLinks) {
  link.media = "all";
}
const splash = document.getElementById("boot-splash");
const stylesReady = Promise.all(
  asyncLinks.map(
    (link) =>
      new Promise<void>((resolve) => {
        if (link.sheet) {
          resolve();
          return;
        }
        link.addEventListener("load", () => resolve(), { once: true });
        link.addEventListener("error", () => resolve(), { once: true });
      }),
  ),
);
void stylesReady.then(() => splash?.remove());
window.setTimeout(() => splash?.remove(), 4000);

// Si la box répond, la page s'ouvre depuis la box (pas depuis Netlify).
void redirectToBoxIfAvailable();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker();
