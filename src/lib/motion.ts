import { useLayoutEffect, useState } from "react";
import { MOTION, damp, stepIndexForProgress, stickyProgress } from "./motionTokens";

const REVEAL_ATTR = "data-reveal";
const VISIBLE_CLASS = "is-visible";

/**
 * Révèle les blocs `[data-reveal]` à leur entrée dans l'écran, une seule fois.
 *
 * - Aucun masquage sans JavaScript : l'état caché n'existe que sous
 *   `.mp[data-motion="on"]`, posé ici avant le premier rendu.
 * - Décalage en cascade entre blocs frères (cartes, rendus, lignes d'état…).
 * - `prefers-reduced-motion: reduce` : aucun masquage, aucun décalage.
 * - Une fois l'animation terminée, l'attribut est retiré pour que les
 *   survols et autres effets reprennent la main sans conflit de transform.
 */
export function useScrollReveal(): void {
  useLayoutEffect(() => {
    if (typeof window === "undefined") return undefined;
    const container = document.querySelector<HTMLElement>(".mp");
    const elements = Array.from(document.querySelectorAll<HTMLElement>(`[${REVEAL_ATTR}]`));
    if (!container || elements.length === 0) return undefined;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timers = new Set<number>();

    for (const el of elements) {
      const parent = el.parentElement;
      if (!parent) continue;
      const siblings = Array.from(parent.children).filter((child) =>
        child.hasAttribute(REVEAL_ATTR),
      );
      const delay = Math.min(Math.max(siblings.indexOf(el), 0), 6) * MOTION.stagger;
      el.style.setProperty("--reveal-delay", `${delay}ms`);
    }

    if (reduce.matches || typeof IntersectionObserver === "undefined") {
      return () => {
        for (const el of elements) el.style.removeProperty("--reveal-delay");
      };
    }

    container.dataset.motion = "on";

    // L'état masqué est posé sans transition au premier rendu ; les transitions
    // ne s'activent qu'après deux images pour ne pas animer des blocs hors écran.
    let readyFrame1 = 0;
    let readyFrame2 = 0;
    readyFrame1 = requestAnimationFrame(() => {
      readyFrame1 = 0;
      readyFrame2 = requestAnimationFrame(() => {
        readyFrame2 = 0;
        container.dataset.motionReady = "on";
      });
    });

    const finish = (el: HTMLElement) => {
      el.removeAttribute(REVEAL_ATTR);
      el.classList.remove(VISIBLE_CLASS);
      el.style.removeProperty("--reveal-delay");
    };

    const reveal = (el: HTMLElement) => {
      el.classList.add(VISIBLE_CLASS);
      const delay = parseFloat(el.style.getPropertyValue("--reveal-delay")) || 0;
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        finish(el);
      }, delay + MOTION.duration.reveal + 140);
      timers.add(timer);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          reveal(entry.target as HTMLElement);
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -14% 0px" },
    );
    for (const el of elements) observer.observe(el);

    const clearReady = () => {
      if (readyFrame1) cancelAnimationFrame(readyFrame1);
      if (readyFrame2) cancelAnimationFrame(readyFrame2);
      readyFrame1 = 0;
      readyFrame2 = 0;
      delete container.dataset.motionReady;
    };

    const onReduceChange = () => {
      if (!reduce.matches) return;
      observer.disconnect();
      clearReady();
      delete container.dataset.motion;
      for (const el of elements) {
        if (el.hasAttribute(REVEAL_ATTR)) finish(el);
      }
    };
    reduce.addEventListener?.("change", onReduceChange);

    return () => {
      observer.disconnect();
      reduce.removeEventListener?.("change", onReduceChange);
      for (const timer of timers) window.clearTimeout(timer);
      clearReady();
      delete container.dataset.motion;
    };
  }, []);
}

/**
 * Active l'animation d'entrée du héros avant le premier rendu (`data-entered`).
 * `active = false` tant que le portail d'ouverture est affiché : l'animation
 * ne démarre qu'une fois le contenu libéré.
 */
export function useEntrance(active = true): boolean {
  const [entered, setEntered] = useState(false);
  useLayoutEffect(() => {
    if (active) setEntered(true);
  }, [active]);
  return entered;
}

/**
 * Chorégraphie liée au défilement du moment « collant » des rendus studio.
 *
 * - Sans mouvement réduit : `data-show-mode="scroll"` transforme la galerie en
 *   scène collante ; la progression 0..1 est écrite dans `--show-progress`
 *   (lissée pour l'inertie) et l'étape active (0..2) est posée sur chaque
 *   `[data-show-item]` (`is-active`) et sur `data-active-step`.
 * - Mouvement réduit : `data-show-mode` est absent, la galerie reste statique
 *   et tous les rendus sont visibles.
 * - Aucun écouteur de défilement n'est laissé actif quand le mode est statique.
 */
export function useScrollChoreography(): void {
  useLayoutEffect(() => {
    if (typeof window === "undefined") return undefined;
    const show = document.querySelector<HTMLElement>("[data-show]");
    if (!show) return undefined;
    const sticky = show.querySelector<HTMLElement>(".mp-show-sticky");
    const items = Array.from(show.querySelectorAll<HTMLElement>("[data-show-item]"));
    if (!sticky || items.length === 0) return undefined;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let active = false;
    let current = 0;
    let lastStep = -1;
    let lastTime = 0;

    const stop = () => {
      active = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      delete show.dataset.showMode;
      delete show.dataset.activeStep;
      show.style.removeProperty("--show-progress");
      for (const item of items) item.classList.remove("is-active");
    };

    const tick = (now: number) => {
      raf = 0;
      if (!active || reduce.matches) return;
      const dt = Math.min(0.06, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const rect = show.getBoundingClientRect();
      const target = stickyProgress(
        rect.top,
        show.offsetHeight,
        sticky.offsetHeight,
        MOTION.showcase.topOffset,
      );
      current = damp(current, target, MOTION.scroll.showcaseLerp, dt);
      if (Math.abs(target - current) < 0.0008) current = target;
      show.style.setProperty("--show-progress", current.toFixed(4));

      const step = stepIndexForProgress(target, items.length);
      if (step !== lastStep) {
        lastStep = step;
        for (let index = 0; index < items.length; index += 1) {
          items[index].classList.toggle("is-active", index === step);
        }
        show.dataset.activeStep = String(step);
      }
      if (current !== target) raf = requestAnimationFrame(tick);
    };

    const requestTick = () => {
      if (!active || raf) return;
      lastTime = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const start = () => {
      if (reduce.matches || active) return;
      active = true;
      current = 0;
      lastStep = 0;
      show.dataset.showMode = "scroll";
      show.dataset.activeStep = "0";
      for (let index = 0; index < items.length; index += 1) {
        items[index].classList.toggle("is-active", index === 0);
      }
      requestTick();
    };

    const sync = () => {
      if (reduce.matches) stop();
      else start();
    };

    start();
    window.addEventListener("scroll", requestTick, { passive: true });
    window.addEventListener("resize", requestTick, { passive: true });
    reduce.addEventListener?.("change", sync);

    return () => {
      window.removeEventListener("scroll", requestTick);
      window.removeEventListener("resize", requestTick);
      reduce.removeEventListener?.("change", sync);
      stop();
    };
  }, []);
}
