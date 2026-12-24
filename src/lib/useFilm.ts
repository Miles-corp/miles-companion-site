import { useEffect, useLayoutEffect } from "react";
import { ScrollTrigger, gsap, prefersReducedMotion, registerFilm, startFilmScroll } from "./film";

/** Défilement inertiel Lenis + synchronisation ScrollTrigger. */
export function useFilmScroll(enabled: boolean): void {
  useEffect(() => startFilmScroll({ enabled }), [enabled]);
}

const CARD_SELECTOR = [
  ".mp-card",
  ".mp-audience",
  ".mp-contact-card",
  ".mp-checklist",
  ".mp-control-panel",
  ".mp-form",
  ".mp-legend-item",
  ".mp-diagram-node",
].join(", ");

const MAGNET_SELECTOR = ".mp-button";

/**
 * Effets cinématographiques des pages publiques, actifs uniquement quand
 * `enabled` est vrai et hors mouvement réduit :
 * - découpe des titres `[data-split]` en mots révélés en flou (Split + blur,
 *   inspiré de React Bits) ;
 * - spotlight qui suit le pointeur sur les cartes ;
 * - boutons légèrement magnétiques ;
 * - citation épinglée `[data-pin-quote]` animée au défilement (GSAP scrub).
 *
 * Sans JavaScript ou en mouvement réduit, aucun titre n'est masqué : les
 * attributs ne sont posés que ici, et tout est restauré au démontage.
 */
export function useFilmEffects(enabled: boolean): void {
  useLayoutEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;
    const root = document.querySelector<HTMLElement>(".mp");
    if (!root) return undefined;
    if (prefersReducedMotion()) return undefined;

    registerFilm();
    root.dataset.filmMotion = "on";

    // ---- 1. Split + blur reveal sur les titres ----
    const splitTargets = Array.from(root.querySelectorAll<HTMLElement>("[data-split]"));
    const originals: Array<{ el: HTMLElement; text: string }> = [];
    for (const el of splitTargets) {
      if (el.dataset.splitReady === "true") continue;
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text) continue;
      originals.push({ el, text });
      const fragment = document.createDocumentFragment();
      const words = text.split(" ");
      let keyIndex = -1;
      let bestLength = 4;
      words.forEach((word, index) => {
        const clean = word.replace(/[^\p{L}\p{N}]/gu, "");
        if (clean.length > bestLength) {
          bestLength = clean.length;
          keyIndex = index;
        }
      });
      words.forEach((word, index) => {
        const outer = document.createElement("span");
        outer.className = index === keyIndex ? "mp-word mp-word--key" : "mp-word";
        const inner = document.createElement("span");
        inner.className = "mp-word-inner";
        inner.textContent = word;
        inner.style.setProperty("--i", String(Math.min(index, 18)));
        outer.appendChild(inner);
        fragment.appendChild(outer);
        if (index < words.length - 1) fragment.appendChild(document.createTextNode(" "));
      });
      el.textContent = "";
      el.appendChild(fragment);
      el.dataset.splitReady = "true";
    }

    // Le mot-clé ne doit jamais provoquer un retour à la ligne pendant qu'il
    // grossit : on mesure l'espace libre sur sa ligne au repos et on adapte sa
    // taille maximale (desktop, tablette, mobile).
    const measureKeyScale = (el: HTMLElement) => {
      const key = el.querySelector<HTMLElement>(".mp-word--key");
      if (!key) return;
      el.classList.add("is-measuring");
      const headingRect = el.getBoundingClientRect();
      const keyRect = key.getBoundingClientRect();
      const words = Array.from(el.querySelectorAll<HTMLElement>(".mp-word"));
      let right = keyRect.right;
      for (const word of words) {
        const rect = word.getBoundingClientRect();
        if (Math.abs(rect.top - keyRect.top) < 4) right = Math.max(right, rect.right);
      }
      const free = Math.max(0, headingRect.right - right - 4);
      const base = Math.max(1, keyRect.width);
      const peak = Math.min(1.78, Math.max(1, 1 + free / base));
      const settle = 1 + (peak - 1) * 0.62;
      el.style.setProperty("--mp-key-peak", `${peak.toFixed(3)}em`);
      el.style.setProperty("--mp-key-settle", `${settle.toFixed(3)}em`);
      el.classList.remove("is-measuring");
    };

    let disposed = false;
    let resizeRaf = 0;
    const measureAll = () => {
      if (disposed) return;
      for (const el of splitTargets) measureKeyScale(el);
    };
    const scheduleMeasure = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        measureAll();
      });
    };
    measureAll();
    scheduleMeasure();
    window.addEventListener("resize", scheduleMeasure);
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!disposed) measureAll();
      });
    }

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add("is-inview");
            observer?.unobserve(entry.target);
          }
        },
        { threshold: 0.12, rootMargin: "0px 0px -12% 0px" },
      );
      for (const el of splitTargets) observer.observe(el);
    } else {
      for (const el of splitTargets) el.classList.add("is-inview");
    }

    // ---- 2. Citation épinglée pilotée au défilement ----
    const ctx = gsap.context(() => {
      const scenes = gsap.utils.toArray("[data-pin-quote]") as HTMLElement[];
      scenes.forEach((scene) => {
        const inner = scene.querySelector<HTMLElement>(".mp-pin-quote-inner");
        if (!inner) return;
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: scene,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.5,
          },
        });
        // Révélation rapide en flou puis tenue nette pendant le reste du défilement.
        tl.fromTo(
          inner,
          { scale: 0.88, opacity: 0.16, filter: "blur(12px)" },
          { scale: 1, opacity: 1, filter: "blur(0px)", duration: 0.38, ease: "power2.out" },
        ).to(inner, { scale: 1.04, opacity: 1, filter: "blur(0px)", duration: 0.62, ease: "none" });
      });
    }, root);

    // ---- 3. Spotlight sur cartes + boutons magnétiques ----
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target as Element | null;
      if (!target || typeof target.closest !== "function") return;
      const card = target.closest<HTMLElement>(CARD_SELECTOR);
      if (card) {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${(event.clientX - rect.left).toFixed(1)}px`);
        card.style.setProperty("--my", `${(event.clientY - rect.top).toFixed(1)}px`);
      }
      const magnet = target.closest<HTMLElement>(MAGNET_SELECTOR);
      if (magnet && !magnet.hasAttribute("disabled")) {
        const rect = magnet.getBoundingClientRect();
        const dx = Math.max(-7, Math.min(7, (event.clientX - (rect.left + rect.width / 2)) * 0.16));
        const dy = Math.max(-5, Math.min(5, (event.clientY - (rect.top + rect.height / 2)) * 0.22));
        magnet.style.translate = `${dx.toFixed(2)}px ${dy.toFixed(2)}px`;
      }
    };
    const onPointerOut = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const magnet = target?.closest?.<HTMLElement>(MAGNET_SELECTOR);
      if (magnet) magnet.style.translate = "";
    };
    root.addEventListener("pointermove", onPointerMove, { passive: true });
    root.addEventListener("pointerout", onPointerOut, { passive: true });

    const refresh = () => ScrollTrigger.refresh();
    const refreshTimer = window.setTimeout(refresh, 140);
    window.addEventListener("load", refresh);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onReduceChange = () => {
      if (!reduce.matches) return;
      ctx.revert();
      observer?.disconnect();
      delete root.dataset.filmMotion;
    };
    reduce.addEventListener?.("change", onReduceChange);

    return () => {
      disposed = true;
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      window.clearTimeout(refreshTimer);
      window.removeEventListener("load", refresh);
      window.removeEventListener("resize", scheduleMeasure);
      reduce.removeEventListener?.("change", onReduceChange);
      root.removeEventListener("pointermove", onPointerMove);
      root.removeEventListener("pointerout", onPointerOut);
      observer?.disconnect();
      ctx.revert();
      for (const { el, text } of originals) {
        el.textContent = text;
        el.classList.remove("is-inview");
        el.classList.remove("is-measuring");
        el.style.removeProperty("--mp-key-peak");
        el.style.removeProperty("--mp-key-settle");
        delete el.dataset.splitReady;
      }
      for (const el of splitTargets) el.classList.remove("is-inview");
      delete root.dataset.filmMotion;
    };
  }, [enabled]);
}
