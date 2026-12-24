import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { gsap } from "gsap";
import { LightRays } from "../fx/LightRays";
import { CurtainWord3D, OPENING_TIMES } from "./CurtainWord3D";
import { sfxCurtainIntro, sfxCurtainOpen, sfxCurtainSwish } from "../../lib/sfx";
import "./curtain.css";

/**
 * Ouverture MILES : les lettres du mot MILES en vraie 3D (M, I depuis la
 * gauche ; L depuis le haut ; E, S depuis la droite) se rassemblent au centre,
 * font un tour complet sur elles-mêmes, puis M/I/E/S quittent l'écran pendant
 * que le L se couche : sa grande barre devient horizontale et grandit jusqu'à
 * remplir l'écran. Le site apparaît alors en miniature et grossit jusqu'à
 * prendre toute la page.
 *
 * La scène WebGL (CurtainWord3D) lit l'horloge de la timeline via `timeRef` :
 * pause, reprise et saut restent synchronisés.
 */
const BOOT_DELAY = 80;
const WORD_WAIT = 1400;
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
  const [ready, setReady] = useState(false);
  const [wordReady, setWordReady] = useState(false);
  const [bootTimedOut, setBootTimedOut] = useState(false);
  const [canStart, setCanStart] = useState(false);
  const [word3dFailed, setWord3dFailed] = useState(false);
  const handleWord3dError = useCallback(() => setWord3dFailed(true), []);
  const handleWord3dReady = useCallback(() => setWordReady(true), []);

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

  // On laisse au GLB le temps de se charger ; un délai de secours évite de
  // bloquer l'ouverture si le modèle ou WebGL tarde.
  useEffect(() => {
    if (!start || wordReady || word3dFailed) return undefined;
    const timer = window.setTimeout(() => setBootTimedOut(true), WORD_WAIT);
    return () => window.clearTimeout(timer);
  }, [start, wordReady, word3dFailed]);

  useEffect(() => {
    if (start && ready && (wordReady || bootTimedOut || word3dFailed)) setCanStart(true);
  }, [start, ready, wordReady, bootTimedOut, word3dFailed]);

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

    const tl = gsap.timeline({
      onComplete: finish,
      onUpdate: () => {
        timeRef.current = tl.time();
      },
    });
    timelineRef.current = tl;
    if (new URLSearchParams(window.location.search).has("debugOpening")) {
      (window as unknown as { __mcCurtainTl?: gsap.core.Timeline }).__mcCurtainTl = tl;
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
      startedRef.current = false;
    };
  }, [start, canStart, reveal, finish, onReveal, onAlmostOpen]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      if (!query.matches) return;
      timelineRef.current?.kill();
      timelineRef.current = null;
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
      onAlmostOpen?.();
      reveal();
      finish();
      onSkip();
    },
    [onSkip, onAlmostOpen, reveal, finish],
  );

  return (
    <>
    <div
      ref={gateRef}
      className={`mc-gate${inline ? " mc-gate--inline" : ""}`}
      data-ready={ready ? "true" : undefined}
      role="dialog"
      aria-modal="true"
      aria-label="Ouverture MILES"
      tabIndex={-1}
    >
      <a className="mc-skip" href="#mp-contenu" onClick={skip}>
        Passer l'ouverture
      </a>

      <div className="mc-orbit" ref={orbitRef} aria-hidden="true">
        <span className="mc-orbit-disc" />
      </div>
      <div className="mc-word-glow" ref={wordGlowRef} aria-hidden="true" />
      <div className="mc-word-stage" ref={wordStageRef} aria-hidden="true">
        {word3dFailed ? (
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
