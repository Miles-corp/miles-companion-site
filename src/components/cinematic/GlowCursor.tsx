import { useEffect, useRef } from "react";

/**
 * Curseur discret et inertiel, accordé au thème papier & encre.
 *
 * Un anneau d'encre et un point vermillon suivent le pointeur avec un
 * ressort amorti (inertie naturelle), sans étincelles ni lueur. L'anneau
 * s'ouvre légèrement au survol des éléments interactifs et se resserre au
 * clic. Le curseur natif reste visible ; le dispositif est désactivé au
 * tactile et en mouvement réduit.
 */
export function GlowCursor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!fine.matches || reduce.matches) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const context = canvas.getContext("2d");
    if (!context) return undefined;

    const readColor = (name: string, fallback: string) => {
      const host = document.querySelector<HTMLElement>(".mp") ?? document.documentElement;
      const value = getComputedStyle(host).getPropertyValue(name).trim();
      return value || fallback;
    };
    const ink = readColor("--mp-ink", "#f4f2ec");
    const accent = readColor("--mp-accent", "#5aa7ff");

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(1.5, window.devicePixelRatio || 1);

    // Deux masses : l'anneau (lent, large) et le point (plus vif).
    let ringX = width / 2;
    let ringY = height / 2;
    let ringVX = 0;
    let ringVY = 0;
    let dotX = width / 2;
    let dotY = height / 2;
    let dotVX = 0;
    let dotVY = 0;
    let targetX = width / 2;
    let targetY = height / 2;
    let ringRadius = 15;
    let ringTarget = 15;
    let press = 1;
    let pressTarget = 1;
    let visible = false;
    let opacity = 0;
    let interactive = false;
    let raf = 0;
    let last = performance.now();

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      targetX = event.clientX;
      targetY = event.clientY;
      if (!visible) {
        ringX = dotX = targetX;
        ringY = dotY = targetY;
        ringVX = ringVY = dotVX = dotVY = 0;
        visible = true;
      }
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      pressTarget = 0.78;
    };

    const onUp = () => {
      pressTarget = 1;
    };

    const onOver = (event: PointerEvent) => {
      const target = event.target as Element | null;
      interactive = Boolean(
        target?.closest?.("a, button, summary, input, textarea, select, [role='button'], [role='tab']"),
      );
    };

    const onLeave = () => {
      visible = false;
    };

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      // Ressorts amortis (raideur, amortissement) : l'anneau traîne un peu,
      // le point suit plus près pour rester lisible.
      const steps = 2;
      const h = dt / steps;
      for (let i = 0; i < steps; i += 1) {
        const ax = (targetX - ringX) * 190 - ringVX * 27;
        const ay = (targetY - ringY) * 190 - ringVY * 27;
        ringVX += ax * h;
        ringVY += ay * h;
        ringX += ringVX * h;
        ringY += ringVY * h;

        const dx = (targetX - dotX) * 520 - dotVX * 39;
        const dy = (targetY - dotY) * 520 - dotVY * 39;
        dotVX += dx * h;
        dotVY += dy * h;
        dotX += dotVX * h;
        dotY += dotVY * h;

        const radiusGoal = interactive ? 26 : 15;
        ringTarget += (radiusGoal - ringTarget) * (1 - Math.exp(-12 * h));
        ringRadius += (ringTarget - ringRadius) * (1 - Math.exp(-16 * h));
        press += (pressTarget - press) * (1 - Math.exp(-18 * h));
        const visibleGoal = visible ? 1 : 0;
        opacity += (visibleGoal - opacity) * (1 - Math.exp(-14 * h));
      }

      context.clearRect(0, 0, width, height);
      if (opacity < 0.01) return;

      const r = ringRadius * press;
      context.globalAlpha = opacity;
      context.beginPath();
      context.arc(ringX, ringY, r, 0, Math.PI * 2);
      context.strokeStyle = ink;
      context.globalAlpha = opacity * (interactive ? 0.5 : 0.32);
      context.lineWidth = 1.1;
      context.stroke();

      context.beginPath();
      context.arc(dotX, dotY, 2.6 * press, 0, Math.PI * 2);
      context.fillStyle = accent;
      context.globalAlpha = opacity * 0.92;
      context.fill();
      context.globalAlpha = 1;
    };

    resize();
    raf = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });
    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <canvas ref={canvasRef} className="mp-glow-cursor" aria-hidden="true" />;
}
