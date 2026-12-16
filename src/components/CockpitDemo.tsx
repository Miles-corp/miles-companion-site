import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Clock, Cpu, Database, FileText, HardDrive, Lock, Repeat, X } from "lucide-react";

const EASE = [0.16, 1, 0.3, 1] as const;

const SENSORS = [
  { label: "Processeur", value: 58, icon: Cpu },
  { label: "Mémoire", value: 43, icon: HardDrive },
  { label: "Disque", value: 71, icon: Database },
];

const MEMORIES = [
  { title: "Mission · Ranger le bureau", meta: "Confirmée · 12 octobre", icon: FileText },
  { title: "Routine · Résumé du lundi", meta: "Active · 08 h 00", icon: Repeat },
  { title: "Souvenir · Dossier de travail", meta: "Local · jamais synchronisé", icon: Lock },
];

function SensorDemo({ reduce }: { reduce: boolean }) {
  return (
    <div className="mp-demo-body">
      <div className="mp-demo-heading">
        <span className="mp-demo-tag">Démo · valeurs d'exemple</span>
        <h3>Boîtier</h3>
      </div>
      <div className="mp-sensor-list">
        {SENSORS.map((item, index) => (
          <div className="mp-sensor-row" key={item.label}>
            <span className="mp-sensor-icon" aria-hidden="true">
              <item.icon size={16} />
            </span>
            <div className="mp-sensor-main">
              <div className="mp-sensor-label">
                <span>{item.label}</span>
                <strong>{item.value}%</strong>
              </div>
              <div className="mp-sensor-track" aria-hidden="true">
                <motion.span
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: `${item.value}%` }}
                  transition={{ duration: 0.8, delay: 0.08 * index, ease: EASE }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className="mp-demo-note">
        Sur la box, chaque valeur vient d'une mesure réelle. Si un capteur manque, l'interface
        affiche sa raison — jamais un chiffre inventé.
      </p>
    </div>
  );
}

function MemoryDemo({ reduce }: { reduce: boolean }) {
  return (
    <div className="mp-demo-body">
      <div className="mp-demo-heading">
        <span className="mp-demo-tag">Démo · contenu d'exemple</span>
        <h3>Mémoire locale</h3>
      </div>
      <ul className="mp-memory-list">
        {MEMORIES.map((item, index) => (
          <motion.li
            key={item.title}
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 * index, ease: EASE }}
          >
            <span className="mp-memory-icon" aria-hidden="true">
              <item.icon size={16} />
            </span>
            <span>
              <strong>{item.title}</strong>
              <small>{item.meta}</small>
            </span>
          </motion.li>
        ))}
      </ul>
      <p className="mp-demo-note">
        Missions, routines et souvenirs vivent dans une base SQLite sur la box. Les journaux
        restent chez vous.
      </p>
    </div>
  );
}

type Outcome = "confirmed" | "refused" | "expired" | null;

function ConsentDemo() {
  const [remaining, setRemaining] = useState(60);
  const [outcome, setOutcome] = useState<Outcome>(null);

  useEffect(() => {
    if (outcome) return undefined;
    if (remaining <= 0) {
      setOutcome("expired");
      return undefined;
    }
    const timer = window.setTimeout(() => setRemaining((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining, outcome]);

  const radius = 28;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="mp-demo-body">
      <div className="mp-demo-heading">
        <span className="mp-demo-tag">Démo · aucune action réelle</span>
        <h3>Confirmation demandée</h3>
      </div>

      <div className="mp-consent">
        <div className="mp-countdown" aria-hidden="true">
          <svg viewBox="0 0 72 72" width="72" height="72">
            <circle cx="36" cy="36" r={radius} className="mp-countdown-track" />
            <circle
              cx="36"
              cy="36"
              r={radius}
              className="mp-countdown-fill"
              style={{
                strokeDasharray: circumference,
                strokeDashoffset: circumference * (1 - remaining / 60),
              }}
            />
          </svg>
          <span>
            <strong>{remaining}</strong>
            <small>s</small>
          </span>
        </div>
        <div>
          <p className="mp-consent-title">
            {outcome === "confirmed"
              ? "Action confirmée — jeton consommé."
              : outcome === "refused"
                ? "Action annulée. Rien n'a été fait."
                : outcome === "expired"
                  ? "Jeton expiré. L'action est refusée."
                  : "Déplacer un fichier vers un dossier autorisé"}
          </p>
          <p className="mp-consent-meta">
            {outcome
              ? "Scénario de démonstration."
              : "Jeton à usage unique · expire dans 60 secondes"}
          </p>
        </div>
      </div>

      <div className="mp-consent-actions">
        {outcome ? (
          <button
            type="button"
            className="mp-demo-btn mp-demo-btn--primary"
            onClick={() => {
              setOutcome(null);
              setRemaining(60);
            }}
          >
            Rejouer la démo
          </button>
        ) : (
          <>
            <button
              type="button"
              className="mp-demo-btn"
              onClick={() => setOutcome("refused")}
            >
              <X size={15} aria-hidden="true" />
              Refuser
            </button>
            <button
              type="button"
              className="mp-demo-btn mp-demo-btn--primary"
              onClick={() => setOutcome("confirmed")}
            >
              <Check size={15} aria-hidden="true" />
              Confirmer
            </button>
          </>
        )}
      </div>

      <p className="mp-demo-note" role="status" aria-live="polite">
        {outcome === "confirmed"
          ? "Dans la vraie box, l'action ne s'exécute qu'après cette confirmation explicite."
          : outcome === "refused" || outcome === "expired"
            ? "Sans confirmation valide, la box ne lance rien."
            : "L'assistant propose. C'est vous qui décidez."}
      </p>
    </div>
  );
}

export function CockpitDemo({ step }: { step: number }) {
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <div className="mp-demo" role="group" aria-label="Aperçu interactif de l'interface Miles Companion">
      <div className="mp-demo-bar">
        <span className="mp-demo-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="mp-demo-name">Miles Companion</span>
        <span className="mp-demo-badge">Aperçu · démo</span>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          {step === 0 ? <SensorDemo reduce={reduceMotion} /> : null}
          {step === 1 ? <MemoryDemo reduce={reduceMotion} /> : null}
          {step === 2 ? <ConsentDemo /> : null}
        </motion.div>
      </AnimatePresence>
      <div className="mp-demo-foot">
        <span className="mp-mono">
          <Clock size={12} aria-hidden="true" /> Interface réelle sur la box
        </span>
        <span className="mp-mono">Démonstration</span>
      </div>
    </div>
  );
}
