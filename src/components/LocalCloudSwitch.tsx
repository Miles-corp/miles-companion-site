import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Box, CloudOff, Globe, HardDrive, User } from "lucide-react";

type Mode = "box" | "cloud";

const EASE = [0.16, 1, 0.3, 1] as const;

const NOTES: Record<Mode, string[]> = {
  box: [
    "Mémoire, missions et journaux : une base locale sur la box.",
    "Écoute en 127.0.0.1 par défaut ; l'ouverture au réseau local est explicite.",
    "Fournisseur IA : local ou distant, vous choisissez sur la box.",
    "Cette page est hébergée sur Netlify ; la box n'envoie rien vers elle.",
  ],
  cloud: [
    "Vos requêtes et votre historique passent par un serveur que vous ne contrôlez pas.",
    "Le service dépend d'une connexion et de la disponibilité du fournisseur.",
    "Les conditions du service décident de ce qui est conservé ou réutilisé.",
    "Comparaison générale : chaque service a ses propres règles.",
  ],
};

export function LocalCloudSwitch() {
  const [mode, setMode] = useState<Mode>("box");
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <div className="mp-switch" data-mode={mode}>
      <div className="mp-switch-head">
        <div className="mp-toggle" role="group" aria-label="Choisir le mode à comparer">
          <button
            type="button"
            className={mode === "box" ? "is-active" : ""}
            aria-pressed={mode === "box"}
            onClick={() => setMode("box")}
          >
            {mode === "box" && !reduceMotion ? (
              <motion.span layoutId="mp-toggle-pill" className="mp-toggle-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
            ) : mode === "box" ? (
              <span className="mp-toggle-pill" />
            ) : null}
            <span>Sur la box</span>
          </button>
          <button
            type="button"
            className={mode === "cloud" ? "is-active" : ""}
            aria-pressed={mode === "cloud"}
            onClick={() => setMode("cloud")}
          >
            {mode === "cloud" && !reduceMotion ? (
              <motion.span layoutId="mp-toggle-pill" className="mp-toggle-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
            ) : mode === "cloud" ? (
              <span className="mp-toggle-pill" />
            ) : null}
            <span>Dans le cloud</span>
          </button>
        </div>
        <span className="mp-mono mp-switch-tag">Démonstration</span>
      </div>

      <div className="mp-flow" aria-hidden="true">
        <div className="mp-flow-node">
          <span className="mp-flow-icon">
            <User size={18} />
          </span>
          <strong>Vous</strong>
          <small>sur votre bureau</small>
        </div>

        <div className="mp-flow-link">
          <span />
          <span />
          <span />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode}
            className={`mp-flow-node mp-flow-node--dest ${mode === "box" ? "is-local" : "is-cloud"}`}
            initial={reduceMotion ? false : { opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, x: -10 }}
            transition={{ duration: 0.3, ease: EASE }}
          >
            <span className="mp-flow-icon">
              {mode === "box" ? <HardDrive size={18} /> : <Globe size={18} />}
            </span>
            <strong>{mode === "box" ? "Votre Miles Box" : "Serveur distant"}</strong>
            <small>{mode === "box" ? "reste chez vous" : "hors de chez vous"}</small>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mp-flow-extra">
        {mode === "box" ? (
          <p className="mp-flow-stop">
            <CloudOff size={15} aria-hidden="true" />
            Pas besoin de sortir pour le cockpit, la mémoire ou les journaux.
          </p>
        ) : (
          <p className="mp-flow-stop mp-flow-stop--cloud">
            <Box size={15} aria-hidden="true" />
            Puis transitent aussi par les services tiers du fournisseur.
          </p>
        )}
      </div>

      <div className="mp-switch-notes">
        <p className="mp-mono">{mode === "box" ? "MODE LOCAL" : "MODE CLOUD"}</p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.ul
            key={mode}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.28, ease: EASE }}
          >
            {NOTES[mode].map((note) => (
              <li key={note}>{note}</li>
            ))}
          </motion.ul>
        </AnimatePresence>
      </div>
    </div>
  );
}
