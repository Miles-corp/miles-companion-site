import { useEffect, useRef, useState } from "react";
import { BoxStage } from "./BoxStage";
import { BoxCalloutLayer } from "./cinematic/BoxCalloutLayer";
import { STUDIO_RENDERS } from "../content/presentation";
import type { BoxAnchorMap } from "../lib/boxAnchors";

/**
 * Chapitre film de la Miles Box : scène 3D épinglée (position sticky) dont la
 * progression est pilotée par le défilement — la caméra orbite, le couvercle
 * se soulève et le boîtier se démonte, pendant que les trois légendes
 * approuvées (boîtier fermé, couvercle, coque ouverte) se relaient.
 *
 * Sans mouvement (ou mouvement réduit), la scène reste statique : poster
 * transparent + les trois légendes visibles en dessous. Aucun masquage de
 * contenu n'est posé sans JavaScript.
 */
export function BoxFilm({ reduceMotion = false }: { reduceMotion?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);
  const anchorsRef = useRef<BoxAnchorMap>({});
  const [activeStep, setActiveStep] = useState(0);
  // La scène 3D (Three.js + modèles) n'est chargée que lorsque le chapitre
  // approche de la fenêtre : le premier écran reste léger, le film reste prêt
  // avant d'être visible grâce à la marge de préchargement.
  const [near, setNear] = useState(reduceMotion);

  useEffect(() => {
    if (reduceMotion) {
      setNear(true);
      return undefined;
    }
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: "800px 0px 800px 0px" },
    );
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [reduceMotion]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const stage = stageRef.current;
    if (!wrap || !stage) return undefined;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const items = Array.from(wrap.querySelectorAll<HTMLElement>("[data-film-caption]"));
    let raf = 0;
    let active = false;
    let current = 0;
    let lastStep = -1;
    let last = 0;

    const setStep = (step: number) => {
      if (step === lastStep) return;
      lastStep = step;
      wrap.dataset.filmStep = String(step);
      items.forEach((item, index) => item.classList.toggle("is-active", index === step));
      setActiveStep(step);
    };

    const syncFilmClass = (rect: DOMRect) => {
      const filmActive =
        wrap.dataset.filmMode === "scroll" &&
        rect.top <= 0 &&
        rect.bottom >= window.innerHeight - 1;
      document.documentElement.classList.toggle("miles-film-active", filmActive);
    };

    const tick = (now: number) => {
      raf = 0;
      if (!active || query.matches) return;
      const dt = Math.min(0.06, Math.max(0.001, (now - last) / 1000));
      last = now;
      const rect = wrap.getBoundingClientRect();
      syncFilmClass(rect);
      const scrollable = Math.max(1, wrap.offsetHeight - stage.offsetHeight);
      const raw = Math.min(1, Math.max(0, -rect.top / scrollable));
      current += (raw - current) * (1 - Math.exp(-9 * dt));
      if (Math.abs(raw - current) < 0.0006) current = raw;
      progressRef.current = current;
      wrap.style.setProperty("--film-progress", current.toFixed(4));
      setStep(current < 0.3 ? 0 : current < 0.6 ? 1 : 2);
      if (current !== raw) raf = requestAnimationFrame(tick);
    };

    const requestTick = () => {
      if (!active || raf) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const start = () => {
      if (query.matches || active) return;
      active = true;
      current = 0;
      lastStep = -1;
      wrap.dataset.filmMode = "scroll";
      requestTick();
    };

    const stop = () => {
      active = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      delete wrap.dataset.filmMode;
      delete wrap.dataset.filmStep;
      document.documentElement.classList.remove("miles-film-active");
      wrap.style.removeProperty("--film-progress");
      items.forEach((item) => item.classList.remove("is-active"));
      progressRef.current = 0;
      lastStep = -1;
      setActiveStep(0);
    };

    const sync = () => {
      if (query.matches) stop();
      else start();
    };

    sync();
    window.addEventListener("scroll", requestTick, { passive: true });
    window.addEventListener("resize", requestTick, { passive: true });
    query.addEventListener?.("change", sync);

    return () => {
      window.removeEventListener("scroll", requestTick);
      window.removeEventListener("resize", requestTick);
      query.removeEventListener?.("change", sync);
      stop();
    };
  }, []);

  return (
    <div className="mp-boxfilm" ref={wrapRef} data-boxfilm>
      <div className="mp-boxfilm-sticky" ref={stageRef}>
        <div className="mp-boxfilm-stage">
          <BoxStage
            variant="film"
            deferred={!near}
            progressRef={progressRef}
            reduceMotion={reduceMotion}
            anchorsRef={anchorsRef}
            autoRotate
          />
        </div>
        <BoxCalloutLayer anchorsRef={anchorsRef} activeStep={activeStep} mode="scroll" />
        <div className="mp-boxfilm-overlay">
          <div className="mp-boxfilm-head">
            <p className="mp-eyebrow">La Miles Box · vue 3D</p>
            <div className="mp-boxfilm-rail" aria-hidden="true">
              <span className="mp-boxfilm-rail-fill" />
            </div>
          </div>
          <div className="mp-boxfilm-captions">
            {STUDIO_RENDERS.map((render, index) => (
              <figure
                className={`mp-boxfilm-caption${index === 0 ? " is-active" : ""}`}
                data-film-caption={index}
                key={render.id}
              >
                <span className="mp-show-index" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")} /{" "}
                  {String(STUDIO_RENDERS.length).padStart(2, "0")}
                </span>
                <figcaption>
                  <strong>{render.title}</strong>
                  <span>{render.caption}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
