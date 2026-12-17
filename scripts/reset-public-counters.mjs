#!/usr/bin/env node
// Remet à zéro les compteurs publics de la préversion Miles Companion :
// votes (likes / dislikes), partages, visites de parrainage et fenêtres de
// limitation. À lancer avant publication ou après des votes / partages de test.
//
//   node scripts/reset-public-counters.mjs                  # préversion (freebuff/site.json)
//   node scripts/reset-public-counters.mjs --url=http://127.0.0.1:8790   # serveur local
//
// La clé est lue dans MILES_CONTACT_READ_KEY, sinon dans le fichier
// ~/.miles-contact-read-key (jamais versionné). Elle n'est jamais affichée.
// Les messages de contact (table contact_messages) ne sont pas touchés.
// Voir docs/CONTACT_PREVERSION.md (section « Remise à zéro des compteurs »).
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
  console.log(`Usage : node scripts/reset-public-counters.mjs [options]

Remet à zéro les compteurs publics de la préversion Miles Companion :
votes (likes et dislikes), partages, visites de parrainage et fenêtres de
limitation. Les messages de contact ne sont pas touchés.

À lancer avant publication, ou après des votes / partages de test, pour que
la page reparte de zéro (0 vote, 0 partage). La commande reste valable après
un redéploiement : les données sont supprimées dans la base du site.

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
    throw new CliError(
      `Impossible de joindre ${url} : ${networkError}\nVérifiez la connexion réseau puis réessayez.`,
    );
  }
  let payload = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = null;
  }
  return { response, raw, payload };
}

function count(value) {
  return Number.isFinite(value) ? value : 0;
}

function plural(value, singular, pluralForm) {
  return `${value} ${value === 1 ? singular : pluralForm}`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }
  const rawBase = options.url || process.env.MILES_PREVIEW_URL || DEFAULT_URL;
  const base = rawBase.replace(/\/+$/, "");
  let parsedBase;
  try {
    parsedBase = new URL(base);
  } catch {
    throw new CliError(`Adresse invalide : ${rawBase}`, 2);
  }
  if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
    throw new CliError(`Adresse invalide (http ou https attendu) : ${rawBase}`, 2);
  }
  const { key, source } = resolveKey(options);
  const authHeaders = { Accept: "application/json", Authorization: `Bearer ${key}` };

  const { response, raw, payload } = await requestJson(`${base}/api/admin/reset-counters`, {
    method: "POST",
    headers: authHeaders,
  });
  if (!response.ok) {
    const detail = payload && typeof payload.error === "string" ? payload.error : raw.slice(0, 200);
    if (response.status === 401) {
      throw new CliError(
        [
          "Clé administrateur refusée (401).",
          `Clé lue depuis : ${source}.`,
          "Vérifiez qu'elle correspond au secret CONTACT_READ_KEY de la préversion (Freebuff Sites → Secrets).",
          "Voir docs/CONTACT_PREVERSION.md (section « Accès des développeurs »).",
        ].join("\n"),
      );
    }
    if (response.status === 503) {
      throw new CliError(
        [
          `Remise à zéro indisponible (503) : ${detail || "non configurée côté Worker."}`,
          "Le secret CONTACT_READ_KEY n'est peut-être pas défini sur la préversion, ou le Worker n'a pas été redéployé après son ajout.",
          "Voir docs/CONTACT_PREVERSION.md (section « Accès des développeurs »).",
        ].join("\n"),
      );
    }
    if (response.status === 404) {
      throw new CliError(
        [
          "Point d'entrée de remise à zéro introuvable (404) sur cette préversion.",
          "Le Worker déployé ne propose pas encore /api/admin/reset-counters : redéployez la préversion (voir docs/CONTACT_PREVERSION.md).",
        ].join("\n"),
      );
    }
    if (response.status === 429) {
      throw new CliError("Trop de requêtes (429). Patientez une minute puis relancez la commande.");
    }
    throw new CliError(
      `Échec de la remise à zéro (HTTP ${response.status}) : ${detail || "réponse illisible"}`,
    );
  }
  if (!payload || payload.ok !== true || !payload.deleted) {
    throw new CliError("Réponse inattendue du serveur (confirmation de remise à zéro absente).");
  }
  const deleted = payload.deleted;

  // Vérification indépendante : la page publique doit lire 0 vote et 0 partage.
  const [voteRes, shareRes] = await Promise.all([
    requestJson(`${base}/api/vote`, { method: "GET", headers: { Accept: "application/json" } }),
    requestJson(`${base}/api/share`, { method: "GET", headers: { Accept: "application/json" } }),
  ]);
  const votes = voteRes.payload || {};
  const shares = shareRes.payload || {};
  const votesOk =
    voteRes.response.ok &&
    count(votes.up) === 0 &&
    count(votes.down) === 0 &&
    count(votes.total) === 0 &&
    Array.isArray(votes.recent) &&
    votes.recent.length === 0 &&
    votes.firstVoteAt == null &&
    votes.lastVoteAt == null;
  const sharesOk = shareRes.response.ok && count(shares.count) === 0;

  console.log("Compteurs publics remis à zéro — préversion Miles Companion");
  console.log(`Source : ${base}/api/admin/reset-counters`);
  console.log(
    `Supprimés : ${plural(count(deleted.votes), "vote", "votes")}, ${plural(count(deleted.shares), "partage", "partages")}, ${plural(count(deleted.visits), "visite de parrainage", "visites de parrainage")}, ${plural(count(deleted.rateEvents), "fenêtre de limitation", "fenêtres de limitation")}.`,
  );
  if (!votesOk || !sharesOk) {
    const left = `votes lus : ${count(votes.up) + count(votes.down)}, partages lus : ${count(shares.count)}`;
    throw new CliError(
      `Les compteurs ne sont pas à zéro après la remise à zéro (${left}). Relancez la commande ou vérifiez le déploiement.`,
    );
  }
  console.log(
    `Vérification : ${plural(count(votes.up), "j'aime", "j'aime")}, ${plural(count(votes.down), "j'aime pas", "j'aime pas")}, ${plural(count(shares.count), "partage", "partages")}.`,
  );
  console.log("");
  console.log("Les messages de contact ne sont pas touchés : node scripts/read-contact-messages.mjs");
}

main().catch((error) => {
  if (error instanceof CliError) {
    console.error(error.message);
    process.exitCode = error.code;
  } else {
    console.error(`Erreur inattendue : ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
});
