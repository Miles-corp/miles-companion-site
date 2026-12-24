import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { Volume2, VolumeX } from "lucide-react";
import { SCORE_TRACKS, cueForSection, nextTrackIndex, trackIndexForSection, trackStart } from "../../lib/soundtrack";
import { setSfxEnabled } from "../../lib/sfx";

const TRACK_VERSION = "20261224b";
const TARGET_VOLUME = 0.28;
// L'intro (rideau + SFX) précède la musique : le volume monte très doucement
// au lieu de surgir d'un coup.
const INTRO_FADE_MS = 4200;
const UNLOCK_FADE_MS = 2600;
// Transition séquentielle : fondu de sortie → court silence → chargement de
// la piste → fondu d'entrée. Une seule source joue à la fois : aucun accord
// de deux morceaux ne se superpose.
const FADE_OUT_MS = 900;
const FADE_IN_MS = 1500;
const QUICK_FADE_OUT_MS = 300;
const QUICK_FADE_IN_MS = 600;
const TOGGLE_FADE_MS = 320;
const TRANSITION_GAP_MS = 240;
const SECTION_DEBOUNCE_MS = 450;
const LOAD_TIMEOUT_MS = 6000;

type PlayMode = "override" | "single" | "sections" | "playlist";

interface TransitionRequest {
  index: number;
  startAt: number;
  quick: boolean;
}

function trackSrc(index: number): string {
  const track = SCORE_TRACKS[index] ?? SCORE_TRACKS[0];
  return `${track.url}?v=${TRACK_VERSION}`;
}

/**
 * Charge une piste dans l'élément audio puis se place sur le repère demandé
 * dès que les métadonnées sont connues (le seek n'est fiable qu'après
 * `loadedmetadata`). Promesse résolue à `canplay` ou après un délai de garde.
 */
function loadAndSeek(
  el: HTMLAudioElement,
  index: number,
  startAt: number,
  isCancelled: () => boolean,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let applied = false;
    let timeout = 0;

    const cleanup = () => {
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("canplay", onReady);
      el.removeEventListener("seeked", onSeeked);
      window.clearTimeout(timeout);
    };
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok && !isCancelled());
    };
    const applySeek = () => {
      if (applied) return;
      applied = true;
      try {
        const duration = el.duration;
        const upper =
          Number.isFinite(duration) && duration > 1 ? Math.max(0, duration - 0.6) : startAt;
        el.currentTime = Math.min(Math.max(0, startAt), upper);
      } catch {
        /* ignoré : la lecture démarrera au début de la piste */
      }
    };
    const onMeta = () => {
      applySeek();
      if (el.readyState >= 3) finish(true);
    };
    const onReady = () => {
      applySeek();
      finish(true);
    };
    const onSeeked = () => {
      if (el.readyState >= 3) finish(true);
    };

    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("canplay", onReady);
    el.addEventListener("seeked", onSeeked);
    timeout = window.setTimeout(() => finish(el.readyState >= 1), LOAD_TIMEOUT_MS);
    el.pause();
    el.src = trackSrc(index);
    el.load();
  });
}

/**
 * Bande-son de la page publique MILES.
 *
 * - Accueil : la musique suit les sections de la page (Trap Sub_Clair pour
 *   l'ouverture et le récit, Disco Sub_Clair pour la Miles Box et
 *   l'écosystème, Bombinsound pour la fin). Le changement de section est
 *   amorti (anti-rebond) et la bascule se fait en fondu de sortie → court
 *   silence → fondu d'entrée.
 * - Soutenir : Bombinsound en boucle.
 * - Partenaires : Disco Sub_Clair en boucle.
 * - Aperçu : `sectionOverride` force le morceau et le repère demandés.
 * - Autres pages : playlist des trois morceaux libres en continu.
 * - Son activé par défaut ; si l'autoplay est bloqué, bandeau visible et
 *   bouton Son ; pause/reprise à la visibilité.
 */
export function Soundtrack({
  className,
  sectionOverride,
}: {
  className?: string;
  /** Force un repère musical (aperçu détaché) au lieu du mode de la page. */
  sectionOverride?: string;
}) {
  const { pathname } = useLocation();
  const [enabled, setEnabled] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const isSupport = pathname === "/soutenir";
  const isPartners = pathname === "/partenaires";
  const isHome = pathname === "/" || pathname === "/presentation";
  const mode: PlayMode = sectionOverride
    ? "override"
    : isSupport || isPartners
      ? "single"
      : isHome
        ? "sections"
        : "playlist";
  const singleIndex = isSupport ? 2 : isPartners ? 1 : 0;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mountedRef = useRef(false);
  const trackIndexRef = useRef(0);
  const currentCueRef = useRef(0);
  const enabledRef = useRef(true);
  const playingRef = useRef(false);
  const blockedRef = useRef(false);
  const hiddenPausedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const opRef = useRef(0);
  const transitioningRef = useRef(false);
  const queuedRef = useRef<TransitionRequest | null>(null);
  const pendingUnlockRef = useRef(false);
  const gapTimerRef = useRef<number | null>(null);
  const sectionRef = useRef("intro");
  const candidateSectionRef = useRef("intro");
  const sectionTimerRef = useRef<number | null>(null);

  const overrideRef = useRef<string | undefined>(sectionOverride);
  overrideRef.current = sectionOverride;
  const modeRef = useRef<PlayMode>(mode);
  modeRef.current = mode;
  const singleIndexRef = useRef(singleIndex);
  singleIndexRef.current = singleIndex;

  const stopAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const animate = useCallback(
    (duration: number, step: (t: number) => void, done?: () => void) => {
      stopAnimation();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / Math.max(1, duration)));
        step(t);
        if (t < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = null;
          done?.();
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [stopAnimation],
  );

  /** Fondu de volume en douceur (smoothstep) entre le volume courant et la cible. */
  const fadeVolume = useCallback(
    (el: HTMLAudioElement, target: number, duration: number, done?: () => void) => {
      const from = el.volume;
      animate(
        duration,
        (t) => {
          const eased = t * t * (3 - 2 * t);
          el.volume = Math.max(0, Math.min(1, from + (target - from) * eased));
        },
        () => {
          el.volume = target;
          done?.();
        },
      );
    },
    [animate],
  );

  const unlockRef = useRef<() => void>(() => {});
  const runTransitionRef = useRef<(index: number, startAt?: number, quick?: boolean, force?: boolean) => void>(
    () => {},
  );
  const startPlaybackRef = useRef<(fadeMs: number, reload?: boolean) => void>(() => {});

  const finishTransition = useCallback((op: number) => {
    if (opRef.current !== op) return;
    transitioningRef.current = false;
    const queued = queuedRef.current;
    queuedRef.current = null;
    if (queued) {
      runTransitionRef.current(queued.index, queued.startAt, queued.quick);
      return;
    }
    if (pendingUnlockRef.current) {
      pendingUnlockRef.current = false;
      unlockRef.current();
    }
  }, []);

  /**
   * Prépare la suite après chargement : relance la lecture avec un fondu
   * d'entrée (ou en sourdine si le navigateur l'exige).
   */
  const startLoadedTrack = useCallback(
    async (el: HTMLAudioElement, op: number, quick: boolean) => {
      const isCancelled = () => opRef.current !== op || !mountedRef.current;
      if (isCancelled()) return;
      if (!enabledRef.current) {
        transitioningRef.current = false;
        return;
      }
      const mutedPlayback = blockedRef.current || el.muted;
      if (mutedPlayback) {
        el.muted = true;
        el.volume = 0;
        try {
          await el.play();
          if (isCancelled()) return;
          playingRef.current = true;
          setPlaying(true);
        } catch {
          if (isCancelled()) return;
          playingRef.current = false;
          blockedRef.current = true;
          setPlaying(false);
          setBlocked(true);
          transitioningRef.current = false;
          return;
        }
        finishTransition(op);
        return;
      }
      el.muted = false;
      el.volume = 0;
      try {
        await el.play();
      } catch {
        if (isCancelled()) return;
        try {
          el.muted = true;
          el.volume = 0;
          await el.play();
          if (isCancelled()) return;
          blockedRef.current = true;
          playingRef.current = true;
          setPlaying(true);
          setBlocked(true);
        } catch {
          if (isCancelled()) return;
          blockedRef.current = true;
          playingRef.current = false;
          setPlaying(false);
          setBlocked(true);
        }
        transitioningRef.current = false;
        return;
      }
      if (isCancelled()) return;
      playingRef.current = true;
      blockedRef.current = false;
      setPlaying(true);
      setBlocked(false);
      fadeVolume(el, TARGET_VOLUME, quick ? QUICK_FADE_IN_MS : FADE_IN_MS);
      finishTransition(op);
    },
    [fadeVolume, finishTransition],
  );

  /**
   * Bascule séquentielle vers une piste et un repère : jamais deux morceaux
   * en même temps. Les demandes concurrentes sont fusionnées dans une file.
   */
  const runTransition = useCallback(
    (nextIndex: number, startAt?: number, quick = false, force = false) => {
      const el = audioRef.current;
      if (!el || !enabledRef.current || !mountedRef.current) return;
      const resolvedStart = startAt ?? trackStart(nextIndex);
      if (
        !force &&
        trackIndexRef.current === nextIndex &&
        currentCueRef.current === resolvedStart &&
        el.getAttribute("src") === trackSrc(nextIndex)
      ) {
        return;
      }
      if (transitioningRef.current) {
        queuedRef.current = { index: nextIndex, startAt: resolvedStart, quick };
        return;
      }

      transitioningRef.current = true;
      const op = ++opRef.current;
      stopAnimation();
      if (gapTimerRef.current !== null) {
        window.clearTimeout(gapTimerRef.current);
        gapTimerRef.current = null;
      }
      const previousIndex = trackIndexRef.current;
      const previousCue = currentCueRef.current;
      trackIndexRef.current = nextIndex;
      currentCueRef.current = resolvedStart;
      const isCancelled = () => opRef.current !== op || !mountedRef.current;
      const rollback = () => {
        if (opRef.current !== op) return;
        trackIndexRef.current = previousIndex;
        currentCueRef.current = previousCue;
        transitioningRef.current = false;
      };
      const load = () => loadAndSeek(el, nextIndex, resolvedStart, isCancelled);

      if (!playingRef.current) {
        // Musique coupée ou pas encore lancée : on charge sans jouer.
        el.pause();
        el.volume = 0;
        void load().then((ok) => {
          if (isCancelled()) return;
          if (!ok) {
            rollback();
            return;
          }
          finishTransition(op);
        });
        return;
      }

      const audible = !blockedRef.current && !el.muted && !el.paused;
      if (!audible) {
        // Lecture en sourdine ou interrompue (fin de piste) : pas de fondu
        // audible, on remplace la piste et on relance.
        el.pause();
        el.volume = 0;
        void load().then((ok) => {
          if (isCancelled()) return;
          if (!ok) {
            rollback();
            return;
          }
          void startLoadedTrack(el, op, quick);
        });
        return;
      }

      // Lecture audible : fondu de sortie, court silence, chargement, fondu d'entrée.
      fadeVolume(el, 0, quick ? QUICK_FADE_OUT_MS : FADE_OUT_MS, () => {
        if (isCancelled()) return;
        el.pause();
        el.volume = 0;
        gapTimerRef.current = window.setTimeout(() => {
          gapTimerRef.current = null;
          if (isCancelled()) return;
          if (!enabledRef.current) {
            transitioningRef.current = false;
            return;
          }
          void load().then((ok) => {
            if (isCancelled()) return;
            if (!ok) {
              rollback();
              return;
            }
            void startLoadedTrack(el, op, quick);
          });
        }, TRANSITION_GAP_MS);
      });
    },
    [fadeVolume, finishTransition, startLoadedTrack, stopAnimation],
  );
  runTransitionRef.current = runTransition;

  /**
   * (Re)lance la piste courante. `reload` charge la piste depuis son repère
   * (démarrage, reprise après visibilité) ; sinon reprend là où la lecture
   * s'était arrêtée (bouton Son).
   */
  const startPlayback = useCallback(
    (fadeMs: number, reload = false) => {
      const el = audioRef.current;
      if (!el || !enabledRef.current || !mountedRef.current) return;
      if (transitioningRef.current) {
        pendingUnlockRef.current = true;
        return;
      }
      transitioningRef.current = true;
      const op = ++opRef.current;
      stopAnimation();
      const isCancelled = () => opRef.current !== op || !mountedRef.current;
      const begin = async () => {
        if (isCancelled() || !enabledRef.current) {
          if (opRef.current === op) transitioningRef.current = false;
          return;
        }
        el.muted = false;
        el.volume = 0;
        try {
          await el.play();
          if (isCancelled()) return;
          playingRef.current = true;
          blockedRef.current = false;
          setPlaying(true);
          setBlocked(false);
          fadeVolume(el, TARGET_VOLUME, fadeMs);
        } catch {
          if (isCancelled()) return;
          try {
            el.muted = true;
            el.volume = 0;
            await el.play();
            if (isCancelled()) return;
            playingRef.current = true;
            blockedRef.current = true;
            setPlaying(true);
            setBlocked(true);
          } catch {
            if (isCancelled()) return;
            playingRef.current = false;
            blockedRef.current = true;
            setPlaying(false);
            setBlocked(true);
          }
        }
        finishTransition(op);
      };
      const srcReady =
        !reload &&
        el.getAttribute("src") === trackSrc(trackIndexRef.current) &&
        el.readyState >= 1;
      if (srcReady) {
        void begin();
        return;
      }
      el.pause();
      el.volume = 0;
      void loadAndSeek(el, trackIndexRef.current, currentCueRef.current, isCancelled).then((ok) => {
        if (isCancelled()) return;
        if (!ok) {
          transitioningRef.current = false;
          return;
        }
        void begin();
      });
    },
    [fadeVolume, finishTransition, stopAnimation],
  );
  startPlaybackRef.current = startPlayback;

  const unlock = useCallback(() => {
    const el = audioRef.current;
    if (!el || !enabledRef.current || !mountedRef.current) return;
    if (transitioningRef.current) {
      pendingUnlockRef.current = true;
      return;
    }
    if (!playingRef.current) {
      startPlaybackRef.current(UNLOCK_FADE_MS, false);
      return;
    }
    if (!blockedRef.current && !el.muted) {
      if (el.paused && !document.hidden) {
        if (el.volume <= 0) el.volume = TARGET_VOLUME;
        void el.play().catch(() => {
          blockedRef.current = true;
          setBlocked(true);
        });
      }
      return;
    }
    // Premier geste : on débloque le son coupé par le navigateur.
    el.muted = false;
    el.volume = 0;
    blockedRef.current = false;
    setBlocked(false);
    void el
      .play()
      .then(() => {
        if (!mountedRef.current || !enabledRef.current || !playingRef.current) return;
        fadeVolume(el, TARGET_VOLUME, UNLOCK_FADE_MS);
      })
      .catch(() => {
        blockedRef.current = true;
        setBlocked(true);
      });
  }, [fadeVolume]);
  unlockRef.current = unlock;

  const toggle = useCallback(() => {
    if (enabledRef.current && (blockedRef.current || !playingRef.current)) {
      unlockRef.current();
      return;
    }
    const next = !enabledRef.current;
    enabledRef.current = next;
    setEnabled(next);
    setSfxEnabled(next);
    const el = audioRef.current;
    if (!el) return;
    if (!next) {
      pendingUnlockRef.current = false;
      queuedRef.current = null;
      ++opRef.current;
      transitioningRef.current = false;
      if (gapTimerRef.current !== null) {
        window.clearTimeout(gapTimerRef.current);
        gapTimerRef.current = null;
      }
      const startVolume = el.volume;
      animate(
        TOGGLE_FADE_MS,
        (t) => {
          el.volume = Math.max(0, Math.min(1, startVolume * (1 - t)));
        },
        () => {
          if (!enabledRef.current) {
            el.pause();
            el.volume = 0;
            playingRef.current = false;
            setPlaying(false);
          }
        },
      );
      return;
    }
    // Réactivation : reprise là où la lecture s'était arrêtée.
    startPlaybackRef.current(UNLOCK_FADE_MS, false);
  }, [animate]);

  useEffect(() => {
    mountedRef.current = true;
    const el = new Audio();
    el.preload = "auto";
    el.volume = 0;
    el.setAttribute("playsinline", "true");
    audioRef.current = el;

    // Nouvelle page : on annule tout état asynchrone de la précédente.
    opRef.current += 1;
    transitioningRef.current = false;
    queuedRef.current = null;
    pendingUnlockRef.current = false;
    hiddenPausedRef.current = false;
    playingRef.current = false;
    blockedRef.current = false;
    setPlaying(false);
    setBlocked(false);
    if (gapTimerRef.current !== null) {
      window.clearTimeout(gapTimerRef.current);
      gapTimerRef.current = null;
    }
    if (sectionTimerRef.current !== null) {
      window.clearTimeout(sectionTimerRef.current);
      sectionTimerRef.current = null;
    }

    const detectSection = (): string => {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-score-section]"));
      if (nodes.length === 0) return "intro";
      const line = window.innerHeight * 0.42;
      let current = nodes[0].dataset.scoreSection || "intro";
      for (const node of nodes) {
        if (node.getBoundingClientRect().top <= line) current = node.dataset.scoreSection || current;
      }
      return current;
    };

    const initialMode = modeRef.current;
    let initialIndex = 0;
    let initialStart = 0;
    let initialSection = "intro";
    if (initialMode === "override" && overrideRef.current) {
      initialSection = overrideRef.current;
      initialIndex = trackIndexForSection(initialSection);
      initialStart = cueForSection(initialSection);
    } else if (initialMode === "single") {
      initialIndex = singleIndexRef.current;
      initialStart = trackStart(initialIndex);
    } else if (initialMode === "sections") {
      initialSection = detectSection();
      initialIndex = trackIndexForSection(initialSection);
      initialStart = cueForSection(initialSection);
    } else {
      initialStart = trackStart(initialIndex);
    }
    sectionRef.current = initialSection;
    candidateSectionRef.current = initialSection;
    trackIndexRef.current = initialIndex;
    currentCueRef.current = initialStart;

    const onEnded = () => {
      if (audioRef.current !== el) return;
      const next = nextTrackIndex(modeRef.current, trackIndexRef.current, SCORE_TRACKS.length);
      // Fin de piste : force le rechargement depuis le départ (même en mode sections/single).
      runTransitionRef.current(next, trackStart(next), true, true);
    };
    el.addEventListener("ended", onEnded);

    const syncSection = () => {
      if (modeRef.current !== "sections") return;
      const next = detectSection();
      if (next === sectionRef.current) {
        candidateSectionRef.current = sectionRef.current;
        if (sectionTimerRef.current !== null) {
          window.clearTimeout(sectionTimerRef.current);
          sectionTimerRef.current = null;
        }
        return;
      }
      if (next === candidateSectionRef.current && sectionTimerRef.current !== null) return;
      candidateSectionRef.current = next;
      if (sectionTimerRef.current !== null) window.clearTimeout(sectionTimerRef.current);
      sectionTimerRef.current = window.setTimeout(() => {
        sectionTimerRef.current = null;
        if (modeRef.current !== "sections") return;
        const targetSection = candidateSectionRef.current;
        if (targetSection === sectionRef.current) return;
        sectionRef.current = targetSection;
        const target = trackIndexForSection(targetSection);
        if (target !== trackIndexRef.current) {
          runTransitionRef.current(target, cueForSection(targetSection), false);
        }
      }, SECTION_DEBOUNCE_MS);
    };
    window.addEventListener("scroll", syncSection, { passive: true });
    window.addEventListener("resize", syncSection, { passive: true });

    const gestures: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "touchstart", "wheel"];
    for (const name of gestures) window.addEventListener(name, unlock, { passive: true });

    const onVisibility = () => {
      if (audioRef.current !== el) return;
      if (document.hidden) {
        if (!playingRef.current) return;
        hiddenPausedRef.current = true;
        // Annule une transition en cours pour ne pas relancer le son en arrière-plan.
        ++opRef.current;
        transitioningRef.current = false;
        queuedRef.current = null;
        pendingUnlockRef.current = false;
        if (gapTimerRef.current !== null) {
          window.clearTimeout(gapTimerRef.current);
          gapTimerRef.current = null;
        }
        stopAnimation();
        if (!el.paused) el.pause();
        return;
      }
      if (!hiddenPausedRef.current || !enabledRef.current) return;
      hiddenPausedRef.current = false;
      const curOp = ++opRef.current;
      transitioningRef.current = true;
      const isCancelled = () => opRef.current !== curOp || !mountedRef.current;
      const srcOk =
        el.getAttribute("src") === trackSrc(trackIndexRef.current) && el.readyState >= 1;
      const ready = srcOk
        ? Promise.resolve(true)
        : loadAndSeek(el, trackIndexRef.current, currentCueRef.current, isCancelled);
      void ready.then((ok) => {
        if (isCancelled() || !ok || !enabledRef.current) {
          if (opRef.current === curOp) transitioningRef.current = false;
          return;
        }
        if (blockedRef.current || el.muted) {
          el.muted = true;
          el.volume = 0;
          void el
            .play()
            .catch(() => undefined)
            .finally(() => {
              if (opRef.current === curOp) transitioningRef.current = false;
            });
          return;
        }
        el.volume = TARGET_VOLUME;
        void el
          .play()
          .catch(() => {
            blockedRef.current = true;
            setBlocked(true);
          })
          .finally(() => {
            if (opRef.current === curOp) transitioningRef.current = false;
          });
      });
    };
    document.addEventListener("visibilitychange", onVisibility);

    void startPlaybackRef.current(INTRO_FADE_MS, true);

    return () => {
      mountedRef.current = false;
      ++opRef.current;
      stopAnimation();
      if (gapTimerRef.current !== null) {
        window.clearTimeout(gapTimerRef.current);
        gapTimerRef.current = null;
      }
      if (sectionTimerRef.current !== null) {
        window.clearTimeout(sectionTimerRef.current);
        sectionTimerRef.current = null;
      }
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("scroll", syncSection);
      window.removeEventListener("resize", syncSection);
      for (const name of gestures) window.removeEventListener(name, unlock);
      el.removeEventListener("ended", onEnded);
      el.pause();
      el.src = "";
      if (audioRef.current === el) audioRef.current = null;
      playingRef.current = false;
      blockedRef.current = false;
      transitioningRef.current = false;
      queuedRef.current = null;
      pendingUnlockRef.current = false;
    };
  }, [pathname, stopAnimation, unlock]);

  useEffect(() => {
    if (!sectionOverride) return;
    const target = trackIndexForSection(sectionOverride);
    const start = cueForSection(sectionOverride);
    sectionRef.current = sectionOverride;
    candidateSectionRef.current = sectionOverride;
    if (target === trackIndexRef.current && currentCueRef.current === start) return;
    runTransitionRef.current(target, start, target === trackIndexRef.current);
  }, [sectionOverride]);

  const audible = enabled && !blocked;
  const label = !enabled
    ? "Activer la musique"
    : blocked
      ? "Activer le son (touchez pour entendre)"
      : "Couper la musique";

  return (
    <>
      <button
        type="button"
        className={`mp-sound-toggle${className ? ` ${className}` : ""}`}
        aria-pressed={enabled}
        data-playing={playing ? "true" : "false"}
        data-blocked={blocked ? "true" : "false"}
        aria-label={label}
        title={label}
        onClick={toggle}
      >
        {audible ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
        <span className="mp-sound-label">Son</span>
        <span className="mp-sound-dot" aria-hidden="true" data-on={audible ? "true" : "false"} />
      </button>
      {blocked && enabled && typeof document !== "undefined"
        ? createPortal(
            <button
              type="button"
              className="mp-sound-banner"
              onClick={unlock}
              aria-label="Activer le son de la musique MILES"
            >
              <span className="mp-sound-banner-icon" aria-hidden="true">
                <VolumeX size={18} />
              </span>
              <span className="mp-sound-banner-text">
                <strong>Le navigateur bloque le son automatique</strong>
                <span>Cliquez ici pour lancer la musique et les effets d'intro.</span>
                <em className="mp-sound-banner-short">Activer le son</em>
              </span>
              <span className="mp-sound-banner-cta">Activer le son</span>
            </button>,
            document.body,
          )
        : null}
    </>
  );
}
