#!/usr/bin/env node
// Supprime tous les messages du formulaire de contact de la préversion Miles
// Companion (nettoyage des messages de test). Les votes et les partages ne sont
// pas touchés : voir scripts/reset-public-counters.mjs pour cela.
//
//   node scripts/delete-contact-messages.mjs                  # préversion (freebuff/site.json)
//   node scripts/delete-contact-messages.mjs --url=http://127.0.0.1:8790   # serveur local
//
// La clé est lue dans MILES_CONTACT_READ_KEY, sinon dans le fichier
// ~/.miles-contact-read-key (jamais versionné). Elle n'est jamais affichée.
// Voir docs/CONTACT_PREVERSION.md (section « Supprimer les messages de test »).
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const FALLBACK_URL = "https://miles-companion-cumkw0-preview.freebuff.site";
const SITE_FILE = new URL("../freebuff/site.json", import.meta.url);

/** URL de la préversion : freebuff/site.json (source unique), sinon repli. */
function resolveDefaultUrl() {
  try {
    const site = JSON.parse(readFileSync(SITE_FILE, "utf8"));
    if (site && typeof site.previewUrl === "string" && site.previewUrl.trim()) {
      return site.previewUrl.trim().replace(/\/+$/, "");
    }
  } catch {
    /* fichier absent ou illisible : repli ci-dessous */
  }
  return FALLBACK_URL;
}

const DEFAULT_URL = resolveDefaultUrl();
const DEFAULT_KEY_FILE = join(homedir(), ".miles-contact-read-key");

class CliError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

function usage() {
  console.log(`Usage : node scripts/delete-contact-messages.mjs [options]

Supprime tous les messages du formulaire de contact de la préversion Miles
Companion. Les votes, partages et visites de parrainage ne sont pas touchés.

Options :
  --url=<adresse>     autre base (défaut : ${DEFAULT_URL}, ou MILES_PREVIEW_URL)
  --key-file=<chemin> fichier contenant la clé (défaut : ~/.miles-contact-read-key)
  --help              affiche cette aide

Clé : variable MILES_CONTACT_READ_KEY, sinon ~/.miles-contact-read-key
(même clé que la lecture des messages : secret CONTACT_READ_KEY de la préversion).
Documentation : docs/CONTACT_PREVERSION.md`);
}

function parseArgs(argv) {
  const options = { url: "", keyFile: "", help: false };
  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("--url=")) options.url = arg.slice("--url=".length);
    else if (arg.startsWith("--key-file=")) options.keyFile = arg.slice("--key-file=".length);
    else throw new CliError(`Option inconnue : ${arg}\n\nLancez --help pour voir les options.`, 2);
  }
  return options;
}

function resolveKey(options) {
  const fromEnv = (process.env.MILES_CONTACT_READ_KEY || "").trim();
  if (fromEnv) return { key: fromEnv, source: "variable MILES_CONTACT_READ_KEY" };
  const file = options.keyFile || DEFAULT_KEY_FILE;
  if (existsSync(file)) {
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      /* traité comme un fichier illisible ci-dessous */
    }
    const key = text.trim();
    if (key) return { key, source: file };
  }
  throw new CliError(
    [
      "Clé administrateur introuvable.",
      "- définissez la variable MILES_CONTACT_READ_KEY, ou",
      `- placez la clé dans ${file} (une seule ligne, sans guillemets).`,
      "Voir docs/CONTACT_PREVERSION.md (section « Accès des développeurs »).",
    ].join("\n"),
  );
}

async function requestJson(url, init) {
  let response = null;
  let raw = "";
  let networkError = "";
  // Un 404 ou un 5xx juste après un redéploiement peut venir d'une propagation
  // encore en cours : on retente jusqu'à 4 fois (2 s d'intervalle).
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(25_000) });
      raw = await response.text().catch(() => "");
    } catch (error) {
      response = null;
      networkError = error instanceof Error ? error.message : String(error);
    }
    const retryable = !response || response.status === 404 || response.status >= 500;
    if (attempt < maxAttempts && retryable) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      continue;
    }
    break;
  }
  if (!response) {
    throw new CliError(`Serveur injoignable (${url}) : ${networkError || "erreur réseau"}`);
  }
  let payload = null;
  try {
    payload = raw ? JSON.parse(raw) : null;
  } catch {
    payload = null;
  }
  return { response, payload, raw };
}

function plural(count, singular, pluralForm) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }
  const base = (options.url || process.env.MILES_PREVIEW_URL || DEFAULT_URL).trim().replace(/\/+$/, "");
  const { key, source } = resolveKey(options);
  const endpoint = `${base}/api/contact/messages`;
  const headers = { Authorization: `Bearer ${key}`, Accept: "application/json" };

  const del = await requestJson(endpoint, { method: "DELETE", headers });
  const { response, payload, raw } = del;
  const detail = payload && typeof payload.error === "string" ? payload.error : raw.slice(0, 160);
  if (!response.ok) {
    if (response.status === 401) {
      throw new CliError(
        [
          "Clé refusée (401).",
          `La clé lue (${source}) ne correspond pas au secret CONTACT_READ_KEY de cette préversion.`,
          "Voir docs/CONTACT_PREVERSION.md (section « Accès des développeurs »).",
        ].join("\n"),
      );
    }
    if (response.status === 503) {
      throw new CliError(
        [
          `Suppression indisponible (503) : ${detail || "non configurée côté Worker."}`,
          "Le secret CONTACT_READ_KEY n'est peut-être pas défini sur la préversion, ou le Worker n'a pas été redéployé après son ajout.",
          "Voir docs/CONTACT_PREVERSION.md (section « Accès des développeurs »).",
        ].join("\n"),
      );
    }
    if (response.status === 404) {
      throw new CliError(
        [
          "Point d'entrée de suppression introuvable (404) sur cette préversion.",
          "Le Worker déployé ne propose pas encore DELETE /api/contact/messages : redéployez la préversion (voir docs/CONTACT_PREVERSION.md).",
        ].join("\n"),
      );
    }
    if (response.status === 429) {
      throw new CliError("Trop de requêtes (429). Patientez une minute puis relancez la commande.");
    }
    throw new CliError(
      `Échec de la suppression (HTTP ${response.status}) : ${detail || "réponse illisible"}`,
    );
  }
  if (!payload || payload.ok !== true) {
    throw new CliError("Réponse inattendue du serveur (confirmation de suppression absente).");
  }
  const deleted = Number(payload.deleted) || 0;

  // Vérification indépendante : la liste des messages doit être vide.
  const check = await requestJson(endpoint, { method: "GET", headers });
  const remaining = check.payload && typeof check.payload.count === "number" ? check.payload.count : null;
  console.log("Messages de contact supprimés — préversion Miles Companion");
  console.log(`Source : ${endpoint}`);
  console.log(`Supprimés : ${plural(deleted, "message", "messages")}.`);
  if (!check.response.ok || remaining !== 0) {
    throw new CliError(
      `La liste des messages n'est pas vide après suppression (restants : ${remaining ?? "inconnu"}). Relancez la commande ou vérifiez le déploiement.`,
    );
  }
  console.log("Vérification : 0 message restant.");
}

main().catch((error) => {
  if (error instanceof CliError) {
    console.error(error.message);
    process.exit(error.code);
  }
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
