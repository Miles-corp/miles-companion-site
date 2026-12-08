import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { registerServiceWorker } from "./pwa";
import { redirectToBoxIfAvailable } from "./boxRedirect";
import "./index.css";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Élément #root absent");
// Si la box répond, la page s'ouvre depuis la box (pas depuis Netlify).
void redirectToBoxIfAvailable();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker();
