import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Link2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Wifi,
} from "lucide-react";
import { QrScanner } from "../components/QrScanner";
import { boxTarget, forgetBox, rememberBox, storedBox } from "../boxLink";
import type { BoxTarget } from "../boxLink";
import { ogImageFor } from "../content/presentation";
import { applySeo, siteBase } from "../lib/seo";
import "../appStyles";

/**
 * Page de connexion de la copie publique : on rejoint d'abord la box, puis
 * son compte est créé ou ouvert sur la box elle-même. Aucun mot de passe ne
 * transite par cette page.
 */
export function ConnectBoxPage() {
  const reduceMotion = useReducedMotion();
  const [address, setAddress] = useState("");
  const [target, setTarget] = useState<BoxTarget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stored, setStored] = useState("");

  useEffect(() => {
    setStored(storedBox());
    const base = siteBase();
    applySeo({
      title: "Rejoindre votre box — Miles Companion",
      description:
        "Connectez votre navigateur à votre Miles Box sur le réseau local, par adresse ou QR code. Le compte est créé et vérifié sur la box.",
      canonical: `${base}/connexion`,
      image: ogImageFor(base),
    });
  }, []);

  function preview(value: string) {
    try {
      const next = boxTarget(value);
      setTarget(next);
      setError(null);
    } catch (exc) {
      setTarget(null);
      setError(exc instanceof Error ? exc.message : "Adresse invalide.");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    preview(address);
  }

  function open() {
    if (!target) return;
    rememberBox(target.origin);
    window.location.assign(target.url);
  }

  function resume() {
    if (!stored) return;
    setAddress(stored);
    preview(stored);
  }

  function forget() {
    forgetBox();
    setStored("");
    setTarget(null);
    setAddress("");
  }

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden="true">
        <span className="blob blob-indigo" />
        <span className="blob blob-cyan" />
        <span className="blob blob-coral" />
      </div>

      <motion.section
        initial={reduceMotion ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="surface w-full max-w-xl p-8"
        aria-labelledby="connect-title"
      >
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-lagoon-600 text-white shadow-lift">
            <Sparkles size={20} aria-hidden="true" />
          </span>
          <span className="leading-tight">
            <strong className="block text-[15px] font-bold tracking-tight">Miles Companion</strong>
            <small className="text-[11px] uppercase tracking-[0.14em] text-ink-soft">
              connexion à la box
            </small>
          </span>
        </div>

        <h1 id="connect-title" className="mt-7 text-3xl font-extrabold tracking-tight">
          Connecter votre box
        </h1>
        <p className="mt-2 text-sm text-ink-soft dark:text-slate-400">
          Chaque utilisateur rejoint sa propre box : saisissez son adresse locale, Tailscale ou
          HTTPS (ou scannez le QR code du boîtier), puis connectez-vous avec votre compte local.
          Aucun compte public n'est créé sur ce site : le premier administrateur est créé au
          premier démarrage de la box, les autres comptes sont créés depuis Réglages.
        </p>

        <ol className="mt-5 flex flex-wrap gap-2 text-[10.5px] font-medium uppercase tracking-[0.12em] text-ink-faint">
          <li className="rounded-pill border border-slate-900/10 px-3 py-1.5 dark:border-white/10">
            01 · Connecter
          </li>
          <li className="rounded-pill border border-slate-900/10 px-3 py-1.5 dark:border-white/10">
            02 · Compte sur la box
          </li>
          <li className="rounded-pill border border-slate-900/10 px-3 py-1.5 dark:border-white/10">
            03 · Cockpit
          </li>
        </ol>

        {stored && !target ? (
          <div className="mt-6 rounded-2xl border border-brand-500/20 bg-brand-500/5 px-4 py-3">
            <p className="flex items-center gap-2 text-sm">
              <Wifi size={16} aria-hidden="true" className="text-brand-600 dark:text-brand-300" />
              Dernière box : <strong className="font-mono text-xs">{stored}</strong>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={resume}
                className="inline-flex items-center gap-2 rounded-pill bg-gradient-to-r from-brand-600 to-lagoon-600 px-4 py-2 text-xs font-semibold text-white shadow-lift"
              >
                Reprendre
                <ArrowRight size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={forget}
                className="inline-flex items-center gap-2 rounded-pill border border-slate-900/10 px-4 py-2 text-xs font-semibold dark:border-white/15"
              >
                Oublier
              </button>
            </div>
          </div>
        ) : null}

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="box-address" className="block text-xs font-medium text-ink-soft dark:text-slate-300">
              Adresse de la box
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="box-address"
                name="address"
                value={address}
                onChange={(event) => {
                  setAddress(event.target.value);
                  setTarget(null);
                  setError(null);
                }}
                placeholder="192.168.1.42:8787 ou 100.x.x.x:8787"
                autoComplete="off"
                spellCheck={false}
                inputMode="url"
                className="min-w-0 flex-1 rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:border-white/10 dark:bg-white/[0.04]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-900/10 px-4 py-3 text-sm font-semibold transition hover:bg-white dark:border-white/10 dark:hover:bg-white/10"
              >
                <Link2 size={15} aria-hidden="true" />
                Vérifier
              </button>
            </div>
            {error ? (
              <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
                {error}
              </p>
            ) : null}
          </div>
        </form>

        {target ? (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 rounded-2xl border border-brand-500/25 bg-brand-500/5 p-4"
          >
            <p className="flex items-start gap-2 text-sm">
              <Box size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-300" />
              <span>
                {target.kind === "pair"
                  ? "Ce QR code va associer cet appareil à la box, puis ouvrir sa page de connexion."
                  : "La page de connexion de la box va s'ouvrir. Connectez-vous avec votre compte local (premier compte administrateur créé au premier démarrage ; autres comptes créés depuis Réglages par un administrateur)."}
              </span>
            </p>
            <p className="mt-2 break-all rounded-xl bg-white/60 px-3 py-2 font-mono text-[11px] text-ink-soft dark:bg-white/[0.04]">
              {target.origin}
            </p>
            <button
              type="button"
              onClick={open}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-pill bg-gradient-to-r from-brand-600 to-lagoon-600 px-5 py-3 text-sm font-semibold text-white shadow-lift transition hover:-translate-y-0.5"
            >
              {target.kind === "pair" ? "Ouvrir l'appairage" : "Ouvrir la connexion"}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setTarget(null)}
              className="mt-2 w-full text-center text-xs text-ink-faint underline-offset-2 hover:underline"
            >
              Ce n'est pas ma box
            </button>
          </motion.div>
        ) : null}

        <div className="mt-7 border-t border-slate-900/10 pt-5 dark:border-white/10">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <QrCode size={16} aria-hidden="true" className="text-brand-600 dark:text-brand-300" />
            Scanner le QR code du boîtier
          </h2>
          <p className="mt-1 text-xs text-ink-faint">
            Caméra du navigateur (HTTPS requis) ou appareil photo du téléphone.
          </p>
          <div className="mt-3">
            <QrScanner
              onResult={(value) => {
                setAddress(value);
                preview(value);
              }}
            />
          </div>
        </div>

        <div className="mt-5 rounded-2xl bg-white/60 px-4 py-3 text-[11px] leading-relaxed text-ink-faint dark:bg-white/[0.03]">
          <p className="flex items-start gap-2">
            <ShieldCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-600" />
            Aucun mot de passe n'est saisi sur cette page. La box reste la seule à vérifier le
            compte et à détenir vos données.
          </p>
          <p className="mt-2">
            L'adresse est affichée par la box au démarrage, par exemple{" "}
            <code className="font-mono">http://192.168.1.42:8787</code>,{" "}
            <code className="font-mono">http://100.x.x.x:8787</code> (Tailscale) ou une URL{" "}
            <code className="font-mono">https://…</code> de tunnel. En HTTP local, la caméra du
            navigateur peut être refusée : scannez alors le QR avec l'appareil photo du téléphone.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/presentation"
            className="inline-flex items-center gap-2 text-xs font-semibold text-brand-700 underline-offset-2 hover:underline dark:text-brand-300"
          >
            Découvrir Miles Companion
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-ink-faint underline-offset-2 hover:underline"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Accueil
          </Link>
        </div>
      </motion.section>
    </main>
  );
}
