import { useCallback, useEffect, useRef, useState } from "react";
import { LancerBar } from "./LancerBar";
import { OpeningCurtain } from "./OpeningCurtain";
import "./opening.css";

/**
 * Ouverture du site public MILES (phase 1, pack de construction IA v2).
 *
 * Le portail est monté à chaque nouvelle entrée sur la page publique de
 * présentation (chargement, actualisation, retour sur la route) et n'est
 * jamais rejoué par un simple rerender, un menu ou un défilement.
 *
 * Deux variantes :
 *   - `lancer` (historique) : curtain → lancer → leaving → démonté ;
 *   - `direct` : curtain → ouverture des panneaux → démonté. Le mot MILES
 *     se découpe en rideau puis disparaît, sans écran intermédiaire ni bouton
 *     LANCER ; la page se révèle derrière les panneaux qui s'écartent.
 *
 * - `curtain` : écran noir très profond, mot MILES centré en Fraunces, seul,
 *   avec un halo bleu électrique très discret concentré sur la fente du L.
 *   Le mot est coupé exactement au milieu du L ; chaque moitié reste
 *   solidaire de son panneau. Une fois le mot entièrement affiché
 *   (`animationend` de `mv-word-in`), il reste visible 1 700 ms, puis les
 *   deux panneaux s'écartent automatiquement, sans clic. Le passage à
 *   `lancer` attend la fin réelle de l'animation des panneaux
 *   (`animationend`), avec un filet de sécurité.
 * - `lancer` : bouton LANCER sombre à fin liseré bleu électrique lumineux,
 *   qui apparaît seulement après la sortie complète des panneaux ; clic
 *   obligatoire.
 * - `leaving` : retour visuel immédiat (pression, anneaux, halo et faisceau
 *   bleus), puis deux volets horizontaux noirs à liseré bleu s'ouvrent au
 *   centre avec une courbe distincte de la séparation du mot, en révélant
 *   progressivement la présentation. `onReveal` est appelé au début réel de
 *   l'ouverture des volets ; `onFinished` à la fin réelle de l'animation.
 *
 * Mouvement réduit : le mot MILES reste affiché, fixe, pendant 1 700 ms,
 * puis LANCER prend sa place par un fondu très court ; le clic sur LANCER
 * reste obligatoire et libère le contenu immédiatement.
 */

const TIMINGS = {
  /** Apparition du mot (opacité + échelle). */
  wordIn: 620,
  /** Tenue du mot, une fois entièrement affiché, avant l'ouverture automatique. */
  hold: 1700,
  /** Glissement symétrique des deux panneaux. */
  open: 900,
  /** Délai maximal d'attente de la police avant affichage. */
  fontWait: 450,
  /** Minuterie de secours si l'animation d'ouverture ne se termine pas. */
  safety: 8200,
  /** Entrée du bouton LANCER. */
  lancerIn: 620,
  /** Retour visuel au clic avant l'ouverture des volets. */
  revealDelay: 260,
  /** Ouverture des volets de sortie (glissement symétrique). */
  exitOpen: 880,
  /** Éclat horizontal et halo au clic. */
  beam: 560,
  bloom: 920,
  /** Fondu/échelle de la page qui se pose derrière les volets. */
  settle: 1100,
  /** Marge de sécurité si un `animationend` n'arrive jamais. */
  finishCushion: 2600,
} as const;

export const OPENING_TIMINGS = {
  ...TIMINGS,
  /** Durée nominale de la transition de sortie après le clic sur LANCER. */
  leaving: TIMINGS.revealDelay + TIMINGS.exitOpen,
} as const;

/**
 * Durées des animations CSS, posées en variables sur le portail :
 * `OPENING_TIMINGS` reste l'unique source des valeurs (JS et CSS).
 */
const TIMING_VARS = {
  "--mv-t-word-in": `${TIMINGS.wordIn}ms`,
  "--mv-t-open": `${TIMINGS.open}ms`,
  "--mv-t-lancer": `${TIMINGS.lancerIn}ms`,
  "--mv-t-reveal-delay": `${TIMINGS.revealDelay}ms`,
  "--mv-t-exit-open": `${TIMINGS.exitOpen}ms`,
  "--mv-t-beam": `${TIMINGS.beam}ms`,
  "--mv-t-bloom": `${TIMINGS.bloom}ms`,
} as React.CSSProperties;

type Phase = "curtain" | "lancer" | "leaving";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function OpeningGate({
  onReveal,
  onFinished,
  onSkip,
  variant = "lancer",
  inline = false,
}: {
  /** Appelé quand les volets commencent réellement à s'ouvrir. */
  onReveal: () => void;
  /** Le portail a libéré l'écran : la page le démonte et donne le focus. */
  onFinished: () => void;
  /** Lien « Aller au contenu » : sortie immédiate. */
  onSkip: () => void;
  /** `direct` : le rideau MILES s'ouvre directement sur la page, sans LANCER. */
  variant?: "lancer" | "direct";
  /** Rendu dans un cadre (aperçu détaché) au lieu du plein écran fixe. */
  inline?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("curtain");
  const [ready, setReady] = useState(false);
  const [wordShown, setWordShown] = useState(false);
  const [open, setOpen] = useState(false);
  const [reduced, setReduced] = useState(prefersReducedMotion);

  const gateRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<Phase>("curtain");
  const startedRef = useRef(false);
  const revealedRef = useRef(false);
  const finishedRef = useRef(false);
  const revealTimer = useRef<number | null>(null);
  const finishTimer = useRef<number | null>(null);

  const {
    wordIn,
    hold,
    open: openMs,
    fontWait,
    safety,
    revealDelay,
    leaving: leavingMs,
    finishCushion,
  } = OPENING_TIMINGS;

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Le portail s'ouvre en haut de page et prend le focus (sans contour).
  useEffect(() => {
    if (!inline) window.scrollTo(0, 0);
    gateRef.current?.focus({ preventScroll: true });
  }, [inline]);

  // Attente courte de la police (déjà préchargée) avant d'afficher le mot.
  useEffect(() => {
    if (phase !== "curtain") return undefined;
    let cancelled = false;
    const show = () => {
      if (!cancelled) setReady(true);
    };
    if (typeof document !== "undefined" && document.fonts) {
      const timer = window.setTimeout(show, fontWait);
      Promise.all([
        document.fonts.load('800 1em "Fraunces"', "MILES"),
        document.fonts.ready,
      ])
        .then(() => {
          window.clearTimeout(timer);
          show();
        })
        .catch(() => {
          window.clearTimeout(timer);
          show();
        });
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }
    show();
    return () => {
      cancelled = true;
    };
  }, [phase, fontWait]);

  const handleWordShown = useCallback(() => setWordShown(true), []);

  // Filet de sécurité : si l'événement de fin d'apparition du mot n'arrive
  // pas, la tenue de 1 700 ms démarre après l'apparition complète du mot.
  useEffect(() => {
    if (phase !== "curtain" || !ready || wordShown) return undefined;
    const timer = window.setTimeout(handleWordShown, wordIn + 150);
    return () => window.clearTimeout(timer);
  }, [phase, ready, wordShown, wordIn, handleWordShown]);

  const clearRevealTimer = useCallback(() => {
    if (revealTimer.current !== null) {
      window.clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
  }, []);

  const clearFinishTimer = useCallback(() => {
    if (finishTimer.current !== null) {
      window.clearTimeout(finishTimer.current);
      finishTimer.current = null;
    }
  }, []);

  // Le portail a disparu sans avoir pu appeler onFinished.
  useEffect(
    () => () => {
      if (revealTimer.current !== null) {
        window.clearTimeout(revealTimer.current);
        revealTimer.current = null;
      }
      if (finishTimer.current !== null) {
        window.clearTimeout(finishTimer.current);
        finishTimer.current = null;
      }
    },
    [],
  );

  const reveal = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    clearRevealTimer();
    onReveal();
  }, [clearRevealTimer, onReveal]);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearRevealTimer();
    clearFinishTimer();
    onFinished();
  }, [clearFinishTimer, clearRevealTimer, onFinished]);

  // Chorégraphie du rideau : le mot reste visible une fois entièrement
  // affiché, puis les panneaux s'ouvrent seuls. En variante `direct`, cette
  // ouverture révèle directement la page et le portail se démonte ensuite.
  // En mouvement réduit, le mot reste fixe puis le portail libère l'écran.
  useEffect(() => {
    if (phase !== "curtain" || !ready || !wordShown) return undefined;
    const holdMs = variant === "direct" ? 1400 : hold;
    const holdTimer = window.setTimeout(() => {
      if (prefersReducedMotion()) {
        setOpen(false);
        if (variant === "direct") {
          reveal();
          finish();
        } else {
          setPhase("lancer");
        }
      } else if (variant === "direct") {
        setOpen(true);
        reveal();
      } else {
        setOpen(true);
      }
    }, holdMs);
    return () => window.clearTimeout(holdTimer);
  }, [phase, ready, wordShown, hold, variant, reveal, finish]);

  // Filet de sécurité : si `animationend` n'arrive pas après l'ouverture,
  // LANCER prend le relais. Le minuteur ne démarre qu'une fois les panneaux
  // partis, jamais avant.
  useEffect(() => {
    if (phase !== "curtain" || !open) return undefined;
    const timer = window.setTimeout(() => {
      if (variant === "direct") finish();
      else setPhase("lancer");
    }, openMs + 900);
    return () => window.clearTimeout(timer);
  }, [phase, open, openMs, variant, finish]);

  // Minuterie de secours : le rideau ne bloque jamais l'arrivée de LANCER.
  useEffect(() => {
    if (phase !== "curtain") return undefined;
    const timer = window.setTimeout(() => {
      if (variant === "direct") finish();
      else setPhase("lancer");
    }, safety);
    return () => window.clearTimeout(timer);
  }, [phase, safety, variant, finish]);

  // Une fois LANCER seul à l'écran, le focus reste sur le portail (sans
  // contour) : Tab mène au lien d'évitement puis au bouton LANCER, dont le
  // focus clavier est alors clairement visible.
  useEffect(() => {
    if (phase !== "lancer") return;
    gateRef.current?.focus({ preventScroll: true });
  }, [phase]);

  // Changement de préférence de mouvement en cours de route.
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      setReduced(query.matches);
      if (!query.matches) return;
      if (phaseRef.current === "curtain") {
        setOpen(false);
        if (variant === "direct") finish();
        else setPhase("lancer");
      } else if (phaseRef.current === "leaving") {
        finish();
      }
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [finish, variant]);

  const handleCurtainOpened = useCallback(() => {
    if (phaseRef.current !== "curtain") return;
    if (variant === "direct") finish();
    else setPhase("lancer");
  }, [variant, finish]);

  const launch = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (prefersReducedMotion()) {
      onFinished();
      return;
    }
    phaseRef.current = "leaving";
    setPhase("leaving");
    // Les événements d'animation CSS pilotent normalement la révélation et
    // la fin ; ces minuteries couvrent un onglet masqué ou des animations
    // désactivées par le système.
    revealTimer.current = window.setTimeout(reveal, revealDelay + 500);
    finishTimer.current = window.setTimeout(finish, leavingMs + finishCushion);
  }, [onFinished, reveal, finish, revealDelay, leavingMs, finishCushion]);

  const skip = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      if (startedRef.current) return;
      startedRef.current = true;
      onSkip();
    },
    [onSkip],
  );

  // Le focus reste dans le portail (contenu principal inerte pendant ce temps).
  const trapFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const root = gateRef.current;
    if (!root) return;
    const nodes = Array.from(
      root.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
    ).filter((node) => node.getClientRects().length > 0);
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (!active || !root.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const leaving = phase === "leaving";
  const showCurtain = phase === "curtain";

  const handleExitAnimationStart = (event: React.AnimationEvent<HTMLDivElement>) => {
    if (event.animationName === "mv-exit-left") reveal();
  };

  const handleExitAnimationEnd = (event: React.AnimationEvent<HTMLDivElement>) => {
    if (event.animationName === "mv-exit-left") finish();
  };

  return (
    <div
      ref={gateRef}
      className={`mv-gate${inline ? " mv-gate--inline" : ""}`}
      data-phase={phase}
      data-variant={variant}
      data-open={open ? "true" : undefined}
      role="dialog"
      aria-modal="true"
      aria-label="Ouverture MILES"
      tabIndex={-1}
      style={TIMING_VARS}
      onKeyDown={trapFocus}
    >
      <a className="mv-skip" href="#mp-contenu" onClick={skip}>
        Aller au contenu
      </a>

      {showCurtain ? (
        <OpeningCurtain
          ready={ready}
          open={open}
          onOpened={handleCurtainOpened}
          onWordShown={handleWordShown}
        />
      ) : null}

      {!showCurtain && variant === "lancer" ? (
        <div className="mv-lancer-wrap">
          {reduced ? (
            <div className="mv-static-title" aria-hidden="true">
              MILES
            </div>
          ) : null}
          <LancerBar leaving={leaving} onLaunch={launch} />
        </div>
      ) : null}

      {leaving && variant === "lancer" ? (
        <>
          <div
            className="mv-exit"
            aria-hidden="true"
            onAnimationStart={handleExitAnimationStart}
            onAnimationEnd={handleExitAnimationEnd}
          >
            <div className="mv-exit-panel mv-exit-panel--left" />
            <div className="mv-exit-panel mv-exit-panel--right" />
          </div>
          <div className="mv-flash" aria-hidden="true">
            <span className="mv-flash-bloom" />
            <span className="mv-flash-beam" />
          </div>
        </>
      ) : null}
    </div>
  );
}
