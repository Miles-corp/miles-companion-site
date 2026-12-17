#!/usr/bin/env node
// Lit et exporte les messages du formulaire de contact de la préversion
// Miles Companion (base D1 `contact_messages` du Worker Freebuff Sites).
//
//   node scripts/read-contact-messages.mjs                  # liste lisible
//   node scripts/read-contact-messages.mjs --csv            # export CSV (;)
//   node scripts/read-contact-messages.mjs --out=messages.csv  # CSV dans un fichier
//
// La clé de lecture est lue dans MILES_CONTACT_READ_KEY, sinon dans le fichier
// ~/.miles-contact-read-key (jamais versionné). Voir docs/CONTACT_PREVERSION.md.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
  console.log(`Usage : node scripts/read-contact-messages.mjs [options]

Lit les messages déposés via le formulaire de contact de la préversion
(du plus récent au plus ancien) et les affiche : date, sujet, nom, e-mail, message.

Options :
  --csv               exporte en CSV (séparateur « ; », UTF-8 avec BOM) sur la sortie standard
  --out=<fichier>     écrit l'export CSV dans ce fichier (UTF-8 ; pratique sous PowerShell)
  --url=<adresse>     autre base (défaut : ${DEFAULT_URL}, ou MILES_PREVIEW_URL)
  --key-file=<chemin> fichier contenant la clé de lecture (défaut : ~/.miles-contact-read-key)
  --help              affiche cette aide

Clé de lecture : variable MILES_CONTACT_READ_KEY, sinon ~/.miles-contact-read-key.
Documentation : docs/CONTACT_PREVERSION.md`);
}

function parseArgs(argv) {
  const options = { csv: false, out: "", url: "", keyFile: "", help: false };
  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--csv") options.csv = true;
    else if (arg.startsWith("--out=")) options.out = arg.slice("--out=".length);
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
      "Clé de lecture introuvable.",
      "- définissez la variable MILES_CONTACT_READ_KEY, ou",
      `- placez la clé dans ${file} (une seule ligne, sans guillemets).`,
      "Voir docs/CONTACT_PREVERSION.md (section « Accès des développeurs »).",
    ].join("\n"),
  );
}

const dateFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? String(iso) : dateFormatter.format(date);
}

function printList(messages, base) {
  console.log("Messages du formulaire de contact — préversion Miles Companion");
  console.log(`Source : ${base}/api/contact/messages`);
  console.log(
    `${messages.length} message${messages.length > 1 ? "s" : ""}, du plus récent au plus ancien.\n`,
  );
  if (!messages.length) {
    console.log("Aucun message pour l'instant.");
    return;
  }
  messages.forEach((message, index) => {
    console.log("─".repeat(72));
    console.log(
      `[${index + 1}] ${formatDate(message.createdAt)} — ${message.subject} (n° ${message.id})`,
    );
    console.log(`De : ${message.name} <${message.email}>`);
    console.log("Message :");
    for (const line of String(message.message).split(/\r?\n/)) console.log(`  ${line}`);
    console.log("");
  });
}

function csvCell(value) {
  let text = String(value ?? "");
  // Neutralise les débuts de formule dans les tableurs (=, +, -, @, tabulation).
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function toCsv(messages) {
  const header = ["id", "date", "sujet", "nom", "email", "message"].join(";");
  const lines = [header];
  for (const message of messages) {
    lines.push(
      [
        csvCell(message.id),
        csvCell(message.createdAt),
        csvCell(message.subject),
        csvCell(message.name),
        csvCell(message.email),
        csvCell(message.message),
      ].join(";"),
    );
  }
  // BOM UTF-8 pour les tableurs, fins de ligne CRLF.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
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

  // Deux essais au maximum : un 404 ou un 5xx juste après un redéploiement de la
  // préversion peut venir d'une propagation encore en cours.
  let response = null;
  let raw = "";
  let networkError = "";
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      response = await fetch(`${base}/api/contact/messages`, {
        method: "GET",
        headers: { Accept: "application/json", Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(25_000),
      });
      raw = await response.text().catch(() => "");
    } catch (error) {
      response = null;
      networkError = error instanceof Error ? error.message : String(error);
    }
    const retryable = !response || response.status === 404 || response.status >= 500;
    if (attempt === 1 && retryable) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }
    break;
  }
  if (!response) {
    throw new CliError(
      `Impossible de joindre ${base} : ${networkError}\nVérifiez la connexion réseau puis réessayez.`,
    );
  }
  let payload = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const detail =
      payload && typeof payload.error === "string" ? payload.error : raw.slice(0, 200);
    if (response.status === 401) {
      throw new CliError(
        [
          "Clé de lecture refusée (401).",
          `Clé lue depuis : ${source}.`,
          "Vérifiez qu'elle correspond au secret CONTACT_READ_KEY de la préversion (Freebuff Sites → Secrets).",
          "Voir docs/CONTACT_PREVERSION.md (section « Accès des développeurs »).",
        ].join("\n"),
      );
    }
    if (response.status === 503) {
      throw new CliError(
        [
          `Lecture indisponible (503) : ${detail || "lecture non configurée côté Worker."}`,
          "Le secret CONTACT_READ_KEY n'est peut-être pas défini sur la préversion, ou le Worker n'a pas été redéployé après son ajout.",
          "Voir docs/CONTACT_PREVERSION.md (section « Accès des développeurs »).",
        ].join("\n"),
      );
    }
    if (response.status === 404) {
      throw new CliError(
        [
          "Point d'entrée de lecture introuvable (404) sur cette préversion.",
          "Le Worker déployé ne propose pas encore /api/contact/messages : redéployez la préversion (voir docs/CONTACT_PREVERSION.md).",
        ].join("\n"),
      );
    }
    throw new CliError(`Échec de la lecture (HTTP ${response.status}) : ${detail || "réponse illisible"}`);
  }
  if (!payload || !Array.isArray(payload.messages)) {
    throw new CliError("Réponse inattendue du serveur (liste de messages absente).");
  }
  if (options.csv || options.out) {
    const csv = toCsv(payload.messages);
    if (options.out) {
      try {
        writeFileSync(options.out, csv, "utf8");
      } catch (error) {
        throw new CliError(
          `Écriture impossible dans ${options.out} : ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      console.log(
        `Export CSV écrit : ${options.out} (${payload.messages.length} message${payload.messages.length > 1 ? "s" : ""}).`,
      );
    } else {
      process.stdout.write(csv);
    }
    return;
  }
  printList(payload.messages, base);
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
