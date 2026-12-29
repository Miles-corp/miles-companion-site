/**
 * API publique du site MILES (Netlify Function `/api/*`).
 *
 * Le contrat complet (vote, carte de soutien, vérification d'identité, idées,
 * administration, comptes legacy et parrainage) vit dans
 * `./lib/api-core.mjs`, partagé avec le serveur d'aperçu local
 * `e2e/static-server.mjs`. Ce fichier ne fait que brancher Netlify Blobs,
 * l'environnement Netlify et `fetch` sur ce cœur.
 *
 * Stockage : Netlify Blobs, store « miles-public-v2 » (aucune migration).
 * E-mail : API Brevo via BREVO_API_KEY, BREVO_FROM_EMAIL, BREVO_FROM_NAME,
 * PUBLIC_SITE_URL.
 */
import { getDeployStore, getStore } from "@netlify/blobs";
import { createApi } from "./lib/api-core.mjs";

const STORE_NAME = "miles-public-v2";

function store() {
  const context = process.env.CONTEXT;
  if (context === "deploy-preview" || context === "branch-deploy") {
    return getDeployStore({ name: STORE_NAME, consistency: "strong" });
  }
  return getStore({ name: STORE_NAME, consistency: "strong" });
}

const api = createApi({
  getBlobs: store,
  env: process.env,
  fetchImpl: (url, init) => fetch(url, init),
  localPreview: false,
  logger: console,
});

export default async function handler(request, context) {
  return await api.handle(request, context);
}

export const config = { path: "/api/*" };
