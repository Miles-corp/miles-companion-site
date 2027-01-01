import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { gsap } from "gsap";
import { LightRays } from "../fx/LightRays";
import { CurtainWord3D, OPENING_TIMES } from "./CurtainWord3D";
import { sfxCurtainIntro, sfxCurtainOpen, sfxCurtainSwish } from "../../lib/sfx";
import { pickOpeningFilmSources } from "../../lib/openingFilm";
import "./curtain.css";

/**
 * Ouverture MILES : hybride film pré-rendu + WebGL de secours.
 *
 * Le plan photoréaliste (acier brossé bleu nuit, 6,2 s à 60 fps) est rendu
 * hors ligne avec Blender Cycles (tools/intro-film) puis lu en <video> muette
 * plein écran, calée sur l'horloge de la timeline GSAP. Si la vidéo ne charge
 * pas à temps (réseau lent, fichier absent), la scène WebGL CurtainWord3D
 * prend le relais sans bloquer l'ouverture.
 *
 * Récit conservé : M et I arrivent de la gauche, L du haut, E et S de la
 * droite ; le mot se pose, fait un tour complet, M/I/E/S sortent, le L se
 * couche et devient une barre lumineuse qui remplit l'écran ; le site
 * apparaît alors en miniature dans son cadre fin et grandit jusqu'à la page.
 */
const BOOT_DELAY = 80;
const WORD_WAIT = 1400;
/** Délai laissé au film pré-rendu (1440p) avant de basculer sur WebGL. */
const FILM_WAIT = 4000;
const GROW_DURATION = 3.1;
const MINIATURE_SCALE = 0.3;

function Word({
  wordRef,
  lRef,
}: {
  wordRef?: React.Ref<HTMLSpanElement>;
  lRef?: React.Ref<HTMLSpanElement>;
}) {
  const depths = [7, 6, 5, 4, 3, 2, 1];
  return (
    <span className="mc-word-stack" aria-hidden="true">
      {depths.map((depth) => (
        <span
          key={depth}
          className="mc-word mc-word--depth"
          style={{ "--d": depth } as CSSProperties}
        >
          <span>MI</span>
          <span>L</span>
          <span>ES</span>
        </span>
      ))}
      <span className="mc-word mc-word--front" ref={wordRef}>
        <span>MI</span>
        <span ref={lRef}>L</span>
        <span>ES</span>
      </span>
    </span>
  );
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function CurtainReveal({
  onReveal,
  onAlmostOpen,
  onFinished,
  onSkip,
  inline = false,
  start = true,
}: {
  onReveal: () => void;
  /** Appelé quand la transition est presque terminée : le contenu peut se dévoiler. */
  onAlmostOpen?: () => void;
  onFinished: () => void;
  onSkip: () => void;
  inline?: boolean;
  start?: boolean;
}) {
  const [reducedMotion] = useState(prefersReducedMotion);
  const [ready, setReady] = useState(false);
  const [wordReady, setWordReady] = useState(false);
  const [bootTimedOut, setBootTimedOut] = useState(false);
  const [canStart, setCanStart] = useState(false);
  const [word3dFailed, setWord3dFailed] = useState(false);
  /** Film pré-rendu : chargement → prêt, ou échec → repli WebGL. */
  const [filmMode, setFilmMode] = useState<"loading" | "ready" | "failed">("loading");
  const [filmSources] = useState(() =>
    pickOpeningFilmSources({
      width: typeof window !== "undefined" ? window.innerWidth || 1280 : 1280,
      portrait:
        typeof window !== "undefined" &&
        (window.matchMedia?.("(max-aspect-ratio: 1/1)")?.matches ?? false),
    }),
  );
  const handleWord3dError = useCallback(() => setWord3dFailed(true), []);
  const handleWord3dReady = useCallback(() => setWordReady(true), []);
  const handleFilmReady = useCallback(() => {
    setFilmMode((mode) => (mode === "failed" ? mode : "ready"));
    setWordReady(true);
  }, []);
  const handleFilmError = useCallback((event: React.SyntheticEvent<HTMLVideoElement>) => {
    // Les erreurs d'une <source> (ex. WebM indisponible) peuvent remonter au
    // <video> alors qu'une autre source reste jouable : on ne bascule en
    // repli WebGL que si le lecteur lui-même est en échec. Le délai de
    // secours couvre de toute façon les cas où aucune source ne charge.
    if (event.target !== event.currentTarget) return;
    setFilmMode("failed");
  }, []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const gateRef = useRef<HTMLDivElement>(null);
  const wordStageRef = useRef<HTMLDivElement>(null);
  const wordGlowRef = useRef<HTMLDivElement>(null);
  const wordFlashRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const orbitRef = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLSpanElement>(null);
  const lRef = useRef<HTMLSpanElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const raysRef = useRef<HTMLDivElement>(null);
  const shutterRef = useRef<HTMLDivElement>(null);
  const sweepRef = useRef<HTMLSpanElement>(null);
  const wordCanvasRef = useRef<HTMLCanvasElement>(null);
  const timeRef = useRef(0);
  const revealedRef = useRef(false);
  const finishedRef = useRef(false);
  const startedRef = useRef(false);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);

  const reveal = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    gateRef.current?.classList.add("is-open");
    onReveal();
  }, [onReveal]);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    timelineRef.current = null;
    onFinished();
  }, [onFinished]);

  useEffect(() => {
    if (!start) return undefined;
    const timer = window.setTimeout(() => setReady(true), BOOT_DELAY);
    return () => window.clearTimeout(timer);
  }, [start]);

  // Détection fiable de la disponibilité du film : certains navigateurs
  // peuvent avoir déjà chargé la vidéo (cache) avant que les gestionnaires
  // React soient posés, ou ne pas relayer loadeddata/canplay. On écoute donc
  // les événements natifs + on sonde readyState tant que le film charge.
  useEffect(() => {
    if (filmMode !== "loading") return undefined;
    const video = videoRef.current;
    if (!video) return undefined;
    const onReady = () => handleFilmReady();
    const onVideoError = () => setFilmMode("failed");
    const events = ["loadedmetadata", "loadeddata", "canplay", "canplaythrough"];
    for (const name of events) video.addEventListener(name, onReady);
    video.addEventListener("error", onVideoError);
    if (video.readyState >= 2) onReady();
    const poll = window.setInterval(() => {
      if (video.readyState >= 2) {
        onReady();
      } else if (video.error) {
        setFilmMode("failed");
      }
    }, 120);
    return () => {
      for (const name of events) video.removeEventListener(name, onReady);
      video.removeEventListener("error", onVideoError);
      window.clearInterval(poll);
    };
  }, [filmMode, handleFilmReady]);

  // On laisse au film (ou au GLB de secours) le temps de se charger ; un
  // délai de secours évite de bloquer l'ouverture si la vidéo ou WebGL tarde.
  // Si le film n'est pas prêt à l'échéance (FILM_WAIT), on bascule sur WebGL.
  useEffect(() => {
    if (!start || reducedMotion || wordReady || word3dFailed) return undefined;
    if (filmMode === "loading") {
      const timer = window.setTimeout(() => {
        setBootTimedOut(true);
        setFilmMode((mode) => (mode === "loading" ? "failed" : mode));
      }, FILM_WAIT);
      return () => window.clearTimeout(timer);
    }
    if (filmMode === "failed") {
      const timer = window.setTimeout(() => setBootTimedOut(true), WORD_WAIT);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [start, reducedMotion, wordReady, word3dFailed, filmMode]);

  useEffect(() => {
    if (start && ready && (reducedMotion || wordReady || bootTimedOut || word3dFailed)) {
      setCanStart(true);
    }
  }, [start, ready, reducedMotion, wordReady, bootTimedOut, word3dFailed]);

  useEffect(() => {
    if (start && !inline) window.scrollTo(0, 0);
    gateRef.current?.focus({ preventScroll: true });
  }, [start, inline]);

  useEffect(() => {
    if (!start || !canStart || startedRef.current) return undefined;
    startedRef.current = true;
    gsap.ticker.lagSmoothing(2000, 100);

    const gate = gateRef.current;
    const wordStage = wordStageRef.current;
    const glow = wordGlowRef.current;
    const flash = wordFlashRef.current;
    const sheen = sheenRef.current;
    const orbit = orbitRef.current;
    const sky = skyRef.current;
    const rays = raysRef.current;
    const shutter = shutterRef.current;
    const shutterBands = shutter
      ? Array.from(shutter.querySelectorAll<HTMLElement>(".mc-shutter-band"))
      : [];
    const sweep = sweepRef.current;

    if (!gate || !wordStage) {
      reveal();
      finish();
      return undefined;
    }

    if (prefersReducedMotion()) {
      timeRef.current = 1.2;
      const timer = window.setTimeout(() => {
        onAlmostOpen?.();
        reveal();
        gsap.to(gate, { autoAlpha: 0, duration: 0.5, ease: "power1.out", onComplete: finish });
      }, 800);
      return () => window.clearTimeout(timer);
    }

    timeRef.current = 0;
    gsap.set(wordStage, { opacity: 1 });
    gsap.set(glow, { opacity: 0, scale: 0.72 });
    gsap.set(flash, { opacity: 0 });
    gsap.set(sheen, { opacity: 0, xPercent: -170, skewX: -18 });
    gsap.set(orbit, { opacity: 0, scale: 0.72 });
    gsap.set(sky, { opacity: 0 });
    if (rays) gsap.set(rays, { opacity: 0 });
    gsap.set(shutter, { opacity: 0 });
    const viewportW = window.innerWidth || 1280;
    const viewportH = window.innerHeight || 720;

    const world = document.querySelector<HTMLElement>(".mp-world");
    const backdrop = document.querySelector<HTMLElement>(".mp-opening-backdrop");
    const beginMiniature = () => {
      onAlmostOpen?.();
      if (world) {
        world.classList.add("mp-world--miniature", "mp-world--reveal");
        gsap.set(world, {
          transformOrigin: "50% 50%",
          transformPerspective: 1400,
          scale: MINIATURE_SCALE,
          rotationX: 9,
          rotationY: -7,
          y: 24,
          borderRadius: "34px",
          opacity: 0,
        });
      }
      if (backdrop) {
        backdrop.classList.add("is-active");
        // Fond noir uni : il ne ressemble pas au fond bleu du site et détache
        // nettement la miniature et les bandes blanches.
        gsap.set(backdrop, { opacity: 1, backgroundColor: "#020308" });
      }
    };

    // Film pré-rendu (si présent) : lecture muette calée sur la timeline.
    const film = videoRef.current;
    if (film) {
      try {
        film.currentTime = 0;
      } catch {
        /* ignore */
      }
      void film.play().catch(() => {
        /* autoplay refusé ou média pas prêt : la timeline continue, le film
           reste sur son poster ; le flash DOM prend le relais. */
      });
    }

    const tl = gsap.timeline({
      onComplete: finish,
      onUpdate: () => {
        timeRef.current = tl.time();
        const video = videoRef.current;
        if (video && video.readyState >= 2 && tl.time() < OPENING_TIMES.gateFadeAt) {
          const target = Math.min(tl.time(), Math.max(0, (video.duration || 6.2) - 0.02));
          // En lecture, on ne recale que les grosses dérives (> 300 ms) pour
          // ne jamais provoquer de micro-saccade ; à l'arrêt (seek debugOpening
          // ou autoplay refusé), on suit la timeline.
          const tolerance = video.paused ? 0.04 : 0.30;
          if (Math.abs(video.currentTime - target) > tolerance) {
            try {
              video.currentTime = target;
            } catch {
              /* ignore */
            }
          }
        }
      },
    });
    timelineRef.current = tl;
    if (new URLSearchParams(window.location.search).has("debugOpening")) {
      (window as unknown as { __mcCurtainTl?: gsap.core.Timeline }).__mcCurtainTl = tl;
      film?.pause();
      tl.pause(0);
    }

    tl.call(sfxCurtainIntro, undefined, 0)
      .to(glow, { opacity: 0.95, scale: 1.08, duration: 1.3, ease: "power2.out" }, 0)
      .to(sky, { opacity: 0.85, duration: 1.15, ease: "power2.out" }, 0)
      .to(rays, { opacity: 0.9, duration: 1.25, ease: "power2.out" }, 0)
      .to(flash, { opacity: 0.22, duration: 0.16, ease: "power2.out" }, 0)
      .to(flash, { opacity: 0, duration: 0.5, ease: "power2.in" }, 0.18)
      // Reflet quand le mot est entièrement formé.
      .to(
        sheen,
        { opacity: 0.95, xPercent: 170, duration: 0.85, ease: "power2.inOut" },
        OPENING_TIMES.convergeEnd - 0.25,
      )
      .to(sheen, { opacity: 0, duration: 0.24 }, OPENING_TIMES.convergeEnd + 0.58)
      // Anneau lumineux qui accompagne le tour complet du mot.
      .to(
        orbit,
        { opacity: 0.62, scale: 1, duration: 0.34, ease: "power2.out" },
        OPENING_TIMES.spinStart - 0.06,
      )
      .to(
        orbit,
        { opacity: 0.2, scale: 1.07, duration: 0.55, ease: "power1.inOut" },
        OPENING_TIMES.spinStart + 0.34,
      )
      .to(
        orbit,
        { opacity: 0, scale: 1.18, duration: 0.32, ease: "power2.in" },
        OPENING_TIMES.spinEnd - 0.12,
      )
      .call(() => onReveal(), undefined, OPENING_TIMES.exitStart)
      .call(sfxCurtainOpen, undefined, OPENING_TIMES.barStart)
      .call(beginMiniature, undefined, OPENING_TIMES.revealAt)
      .call(sfxCurtainSwish, undefined, OPENING_TIMES.revealAt + 0.04)
      // La barre du L remplit l'écran : éclat bref, puis tout le site (fond
      // Liquid Chrome compris) apparaît en miniature sur fond clair et grandit
      // lentement pendant que ce fond se grise. Le tout est piloté par la même
      // timeline GSAP, donc jamais désynchronisé.
      .to(
        flash,
        { opacity: 0.98, duration: OPENING_TIMES.flashPeakAt - OPENING_TIMES.flashInAt, ease: "power2.in" },
        OPENING_TIMES.flashInAt,
      )
      .to(flash, { opacity: 0, duration: 0.45, ease: "power2.out" }, OPENING_TIMES.flashOutAt)
      .to(glow, { opacity: 0, scale: 1.5, duration: 0.6, ease: "power2.in" }, OPENING_TIMES.barStart + 0.2)
      .to([rays, sky], { opacity: 0, duration: 0.7, ease: "power2.in" }, OPENING_TIMES.flashOutAt)
      .to(gate, { autoAlpha: 0, duration: 0.45, ease: "power2.inOut" }, OPENING_TIMES.gateFadeAt);

    // Diaphragme d'appareil photo : un cadre-contour se referme brièvement
    // autour du site en miniature, puis s'ouvre pendant que le site grandit.
    const growStart = OPENING_TIMES.revealAt;
    if (shutter) {
      tl.to(shutter, { opacity: 1, duration: 0.06, ease: "none" }, growStart - 0.02);
    }
    if (world || shutterBands.length) {
      // Cadre rectangulaire taillé comme le site : les 4 bandes blanches,
      // fines, entourent exactement la miniature (même format que la page).
      // Révélation fluide et monotone, sans battement : le cadre et la carte
      // 3D avancent en douceur pendant qu'un unique glissement lumineux passe.
      const progress = { s: MINIATURE_SCALE, rx: 9, ry: -7, y: 24 };
      const bandThickness = Math.max(12, Math.min(30, Math.min(viewportW, viewportH) * 0.035));
      const applyFrame = () => {
        const s = progress.s;
        const rectW = viewportW * s;
        const rectH = viewportH * s;
        const left = (viewportW - rectW) / 2;
        const top = (viewportH - rectH) / 2;
        const band = bandThickness;
        for (const bandEl of shutterBands) {
          const dir = bandEl.dataset.dir;
          if (dir === "top" || dir === "bottom") {
            bandEl.style.left = `${left - band}px`;
            bandEl.style.top = `${dir === "top" ? top - band : top + rectH}px`;
            bandEl.style.width = `${rectW + band * 2}px`;
            bandEl.style.height = `${band}px`;
          } else {
            bandEl.style.left = `${dir === "left" ? left - band : left + rectW}px`;
            bandEl.style.top = `${top}px`;
            bandEl.style.width = `${band}px`;
            bandEl.style.height = `${rectH}px`;
          }
        }
        if (world) {
          gsap.set(world, {
            scale: s,
            rotationX: progress.rx,
            rotationY: progress.ry,
            y: progress.y,
          });
        }
      };
      applyFrame();
      gsap.set(world, { opacity: 0 });
      if (world) {
        tl.to(world, { opacity: 1, duration: 0.2, ease: "power1.out" }, growStart);
        tl.to(
          progress,
          {
            s: 1,
            rx: 0,
            ry: 0,
            y: 0,
            duration: 2.85,
            ease: "power3.inOut",
            onUpdate: applyFrame,
          },
          growStart,
        );
        tl.to(world, { borderRadius: "0px", duration: 1.15, ease: "power2.inOut" }, growStart + 1.7);
      }
      if (sweep) {
        tl.fromTo(
          sweep,
          { x: -viewportW * 0.8, opacity: 0 },
          { x: viewportW * 1.85, opacity: 0.95, duration: 1.45, ease: "power2.inOut" },
          growStart + 0.55,
        ).to(sweep, { opacity: 0, duration: 0.35, ease: "power1.in" }, growStart + 1.75);
      }
    }
    if (shutter) {
      tl.to(shutter, { opacity: 0, duration: 0.35, ease: "power1.out" }, growStart + GROW_DURATION - 0.3);
    }
    const growEnd = OPENING_TIMES.revealAt + GROW_DURATION;
    tl.to(
      {},
      { duration: Math.max(0.01, OPENING_TIMES.finishAt - growEnd) },
      growEnd,
    );

    return () => {
      tl.kill();
      if (timelineRef.current === tl) timelineRef.current = null;
      film?.pause();
      startedRef.current = false;
    };
  }, [start, canStart, reveal, finish, onReveal, onAlmostOpen]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      if (!query.matches) return;
      timelineRef.current?.kill();
      timelineRef.current = null;
      videoRef.current?.pause();
      timeRef.current = 1.2;
      reveal();
      finish();
    };
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, [reveal, finish]);

  const skip = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      timelineRef.current?.kill();
      timelineRef.current = null;
      videoRef.current?.pause();
      onAlmostOpen?.();
      reveal();
      finish();
      onSkip();
    },
    [onSkip, onAlmostOpen, reveal, finish],
  );

  const filmActive = !reducedMotion && filmMode !== "failed";

  return (
    <>
    <div
      ref={gateRef}
      className={`mc-gate${inline ? " mc-gate--inline" : ""}${filmActive ? " mc-gate--film" : ""}`}
      data-ready={ready ? "true" : undefined}
      role={inline ? undefined : "dialog"}
      aria-modal={inline ? undefined : true}
      aria-label={inline ? undefined : "Ouverture MILES"}
      tabIndex={inline ? undefined : -1}
    >
      {!inline ? (
        <a className="mc-skip" href="#mp-contenu" onClick={skip}>
          Passer l'ouverture
        </a>
      ) : null}

      <div className="mc-orbit" ref={orbitRef} aria-hidden="true">
        <span className="mc-orbit-disc" />
      </div>
      <div className="mc-word-glow" ref={wordGlowRef} aria-hidden="true" />
      <div className="mc-word-stage" ref={wordStageRef} aria-hidden="true">
        {reducedMotion ? (
          <div className="mc-word-fallback">
            <Word wordRef={wordRef} lRef={lRef} />
          </div>
        ) : filmMode !== "failed" ? (
          <video
            ref={videoRef}
            className="mc-word-video"
            muted
            playsInline
            preload="auto"
            poster="/assets/img/miles-intro-v2-poster.webp"
            disablePictureInPicture
            tabIndex={-1}
            onLoadedData={handleFilmReady}
            onCanPlay={handleFilmReady}
            onError={handleFilmError}
          >
            <source src={filmSources.mp4} type="video/mp4" />
            {filmSources.webm ? <source src={filmSources.webm} type="video/webm" /> : null}
          </video>
        ) : word3dFailed ? (
          <div className="mc-word-fallback">
            <Word wordRef={wordRef} lRef={lRef} />
          </div>
        ) : (
          <>
            <canvas ref={wordCanvasRef} className="mc-word-canvas" />
            <CurtainWord3D
              onError={handleWord3dError}
              onReady={handleWord3dReady}
              targetCanvasRef={wordCanvasRef}
              timeRef={timeRef}
            />
          </>
        )}
        <div className="mc-word-sheen" ref={sheenRef} aria-hidden="true" />
      </div>
      <div className="mc-word-flash" ref={wordFlashRef} aria-hidden="true" />
      <div className="mc-sky mc-sky--gate" ref={skyRef} aria-hidden="true" />
      <div className="mc-rays" ref={raysRef} aria-hidden="true">
        <LightRays tone="blue" />
      </div>
    </div>
    <div className="mc-shutter" ref={shutterRef} aria-hidden="true">
      <span className="mc-shutter-band mc-shutter-band--top" data-dir="top" />
      <span className="mc-shutter-band mc-shutter-band--right" data-dir="right" />
      <span className="mc-shutter-band mc-shutter-band--bottom" data-dir="bottom" />
      <span className="mc-shutter-band mc-shutter-band--left" data-dir="left" />
      <span className="mc-shutter-sweep" ref={sweepRef} />
    </div>
    </>
  );
}
