import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { Volume2, VolumeX } from "lucide-react";
import { SCORE_TRACKS, cueForSection, trackIndexForSection, trackStart } from "../../lib/soundtrack";
import { setSfxEnabled } from "../../lib/sfx";

const TRACK_VERSION = "20261225a";
const SOUND_STORAGE_KEY = "miles_sound_enabled";
const TARGET_VOLUME = 0.28;

/** Musique opt-in : aucun MP3 n'est téléchargé avant un clic explicite sur « Son ». */
function readSoundPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}
// L'intro (rideau + SFX) précède la musique : le volume monte très doucement
// au lieu de surgir d'un coup.
const INTRO_FADE_MS = 4200;
const UNLOCK_FADE_MS = 2600;
// Fondu croisé (crossfade) : l'ancienne piste continue de jouer pendant le
// chargement de la nouvelle, puis les deux volumes s'échangent en cosinus /
// sinus (courbe à puissance constante). Aucun silence, aucune coupure.
const FADE_IN_MS = 1500;
const QUICK_FADE_IN_MS = 650;
const CROSSFADE_MS = 1800;
const TOGGLE_FADE_MS = 320;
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
 *   l'ouverture et le récit, Disco Sub_Clair pour la Miles Box, Lueur pour
 *   l'écosystème, Bombinsound pour « Construire ensemble », Nuit douce pour
 *   l'outro). Le changement de section est amorti et la bascule se fait en
 *   fondu croisé fluide, sans silence.
 * - Soutenir : Nuit douce, puis suite de la playlist sans boucle immédiate.
 * - Partenaires : Disco Sub_Clair, puis suite de la playlist.
 * - Aperçu : `sectionOverride` force le morceau et le repère demandés.
 * - Autres pages : playlist des cinq morceaux en continu.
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
  const [enabled, setEnabled] = useState(readSoundPreference);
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
  const singleIndex = isSupport ? 4 : isPartners ? 1 : 0;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const decksRef = useRef<Set<HTMLAudioElement>>(new Set());
  const onEndedRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(false);
  const trackIndexRef = useRef(0);
  const currentCueRef = useRef(0);
  const enabledRef = useRef(enabled);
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

  /** Crée un élément audio (« deck ») avec son gestionnaire de fin de piste. */
  const makeDeck = useCallback(() => {
    const deck = new Audio();
    deck.preload = "metadata";
    deck.volume = 0;
    deck.setAttribute("playsinline", "true");
    deck.onended = () => {
      if (audioRef.current === deck) onEndedRef.current?.();
    };
    decksRef.current.add(deck);
    return deck;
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

      // Lecture audible : fondu croisé avec un second élément audio. L'ancienne
      // piste continue pendant le chargement ; les volumes s'échangent ensuite
      // en cosinus/sinus (puissance constante) : transition imperceptible.
      const nextEl = makeDeck();
      void loadAndSeek(nextEl, nextIndex, resolvedStart, isCancelled).then(async (ok) => {
        const discard = () => {
          nextEl.onended = null;
          nextEl.pause();
          nextEl.src = "";
          decksRef.current.delete(nextEl);
        };
        if (!ok || isCancelled()) {
          discard();
          if (!isCancelled()) rollback();
          return;
        }
        if (!enabledRef.current) {
          discard();
          transitioningRef.current = false;
          return;
        }
        nextEl.muted = false;
        nextEl.volume = 0;
        try {
          await nextEl.play();
        } catch {
          discard();
          if (!isCancelled()) {
            rollback();
            fadeVolume(el, TARGET_VOLUME, 250);
          }
          return;
        }
        if (isCancelled()) {
          discard();
          return;
        }
        const fadeMs = quick ? QUICK_FADE_IN_MS : CROSSFADE_MS;
        const fromOld = el.volume;
        stopAnimation();
        const startedAt = performance.now();
        const step = (now: number) => {
          const progress = Math.min(1, Math.max(0, (now - startedAt) / Math.max(1, fadeMs)));
          const oldGain = Math.cos(progress * Math.PI * 0.5);
          const newGain = Math.sin(progress * Math.PI * 0.5);
          el.volume = Math.max(0, Math.min(1, fromOld * oldGain));
          nextEl.volume = Math.max(0, Math.min(1, TARGET_VOLUME * newGain));
          if (progress < 1) {
            rafRef.current = requestAnimationFrame(step);
            return;
          }
          rafRef.current = null;
          el.onended = null;
          el.pause();
          el.src = "";
          decksRef.current.delete(el);
          nextEl.volume = TARGET_VOLUME;
          audioRef.current = nextEl;
          playingRef.current = true;
          blockedRef.current = false;
          setPlaying(true);
          setBlocked(false);
          finishTransition(op);
        };
        rafRef.current = requestAnimationFrame(step);
      });
    },
    [fadeVolume, finishTransition, startLoadedTrack, stopAnimation, makeDeck],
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
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* stockage indisponible : le choix reste valable pour la session */
    }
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
    const el = makeDeck();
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

    // Fin de piste : on enchaîne sur la piste suivante (jamais la même en
    // boucle immédiate), sauf en mode aperçu ciblé.
    onEndedRef.current = () => {
      const next =
        modeRef.current === "override"
          ? trackIndexRef.current
          : (trackIndexRef.current + 1) % SCORE_TRACKS.length;
      runTransitionRef.current(next, trackStart(next), true, true);
    };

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
      const active = audioRef.current;
      if (!active) return;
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
        if (!active.paused) active.pause();
        return;
      }
      if (!hiddenPausedRef.current || !enabledRef.current) return;
      hiddenPausedRef.current = false;
      const curOp = ++opRef.current;
      transitioningRef.current = true;
      const isCancelled = () => opRef.current !== curOp || !mountedRef.current;
      const srcOk =
        active.getAttribute("src") === trackSrc(trackIndexRef.current) && active.readyState >= 1;
      const ready = srcOk
        ? Promise.resolve(true)
        : loadAndSeek(active, trackIndexRef.current, currentCueRef.current, isCancelled);
      void ready.then((ok) => {
        if (isCancelled() || !ok || !enabledRef.current) {
          if (opRef.current === curOp) transitioningRef.current = false;
          return;
        }
        if (blockedRef.current || active.muted) {
          active.muted = true;
          active.volume = 0;
          void active
            .play()
            .catch(() => undefined)
            .finally(() => {
              if (opRef.current === curOp) transitioningRef.current = false;
            });
          return;
        }
        active.volume = TARGET_VOLUME;
        void active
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

    setSfxEnabled(enabledRef.current);
    if (enabledRef.current) {
      void startPlaybackRef.current(INTRO_FADE_MS, true);
    }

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
      onEndedRef.current = null;
      for (const deck of decksRef.current) {
        deck.onended = null;
        deck.pause();
        deck.src = "";
      }
      decksRef.current.clear();
      audioRef.current = null;
      playingRef.current = false;
      blockedRef.current = false;
      transitioningRef.current = false;
      queuedRef.current = null;
      pendingUnlockRef.current = false;
    };
  }, [pathname, stopAnimation, unlock, makeDeck]);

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
  // Le libellé accessible doit contenir le texte visible « Son »
  // (règle axe label-content-name-mismatch).
  const label = !enabled
    ? "Son : activer la musique"
    : blocked
      ? "Son : activer le son (touchez pour entendre)"
      : "Son : couper la musique";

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
