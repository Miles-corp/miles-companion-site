import { useEffect, useRef } from "react";
import {
  createParticles,
  particleCountForWidth,
  ribbonPoints,
  scrollProgress,
} from "../lib/cinematic";
import type { Particle } from "../lib/cinematic";

const TONES = ["rgba(90, 167, 255,", "rgba(167, 139, 250,", "rgba(0, 209, 255,"];

/**
 * Nappe cinématique 2D derrière la page publique : poussières lumineuses et
 * rubans bleu/violet réagissant doucement au pointeur et au défilement.
 * Canvas 2D uniquement (un seul contexte WebGL reste réservé au boîtier 3D).
 * Mouvement réduit : fond statique, aucune boucle d'animation.
 */
export function CinematicBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const context = canvas.getContext("2d");
    if (!context) return undefined;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let particles: Particle[] = createParticles(particleCountForWidth(width));
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;
    let progress = 0;
    let frame = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      particles = createParticles(particleCountForWidth(width));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      targetX = (event.clientX / Math.max(1, width) - 0.5) * 2;
      targetY = (event.clientY / Math.max(1, height) - 0.5) * 2;
    };

    const onScroll = () => {
      progress = scrollProgress(
        window.scrollY,
        document.documentElement.scrollHeight,
        window.innerHeight,
      );
    };

    const drawRibbon = (
      time: number,
      offset: number,
      amplitude: number,
      colorA: string,
      colorB: string,
      alpha: number,
    ) => {
      const points = ribbonPoints(width, height, offset + time * 0.08 + progress * 2.4, amplitude, 34);
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, colorA);
      gradient.addColorStop(0.5, colorB);
      gradient.addColorStop(1, "rgba(0, 209, 255, 0)");
      context.save();
      context.globalAlpha = alpha;
      context.strokeStyle = gradient;
      context.lineWidth = Math.max(1, Math.min(3.2, width / 520));
      context.shadowBlur = 28;
      context.shadowColor = "rgba(90, 167, 255, 0.45)";
      context.beginPath();
      const shiftedY = height * (0.52 + progress * 0.22) + pointerY * 16;
      points.forEach((point, index) => {
        const x = point.x + pointerX * 18;
        const y = shiftedY + (point.y - height * 0.5) + Math.sin(time * 0.4 + index * 0.2) * 4;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
      context.restore();
    };

    const render = (now: number) => {
      pointerX += (targetX - pointerX) * 0.04;
      pointerY += (targetY - pointerY) * 0.04;
      context.clearRect(0, 0, width, height);
      const time = now / 1000;

      // Halos volumétriques très discrets, décalés par le pointeur.
      const halo = context.createRadialGradient(
        width * (0.72 + pointerX * 0.02),
        height * (0.26 + pointerY * 0.02),
        0,
        width * 0.68,
        height * 0.32,
        Math.max(width, height) * 0.72,
      );
      halo.addColorStop(0, "rgba(60, 110, 255, 0.16)");
      halo.addColorStop(0.45, "rgba(109, 64, 214, 0.08)");
      halo.addColorStop(1, "rgba(4, 5, 6, 0)");
      context.fillStyle = halo;
      context.fillRect(0, 0, width, height);

      if (!reduced.matches) {
        drawRibbon(time, 0.2, 74, "rgba(90, 167, 255, 0.85)", "rgba(167, 139, 250, 0.7)", 0.32);
        drawRibbon(time * 0.7 + 4, 1.8, 52, "rgba(167, 139, 250, 0.7)", "rgba(0, 209, 255, 0.6)", 0.2);
      } else {
        drawRibbon(0, 0.2, 74, "rgba(90, 167, 255, 0.55)", "rgba(167, 139, 250, 0.45)", 0.22);
      }

      // Poussières en profondeur : dérive lente, parallaxe pointeur/défilement.
      for (const particle of particles) {
        const driftX = Math.sin(time * particle.speed + particle.phase) * 14 * particle.depth;
        const driftY = Math.cos(time * particle.speed * 0.8 + particle.phase) * 10 * particle.depth;
        const x =
          particle.x * width + driftX + pointerX * 26 * particle.depth;
        const y =
          ((particle.y + progress * 0.12 * particle.depth) % 1) * height +
          driftY +
          pointerY * 16 * particle.depth;
        const twinkle = reduced.matches
          ? 0.55
          : 0.35 + 0.35 * Math.sin(time * (0.6 + particle.speed) + particle.phase);
        context.beginPath();
        context.fillStyle = `${TONES[particle.tone]}${twinkle.toFixed(3)})`;
        context.arc(x, y, particle.radius * particle.depth, 0, Math.PI * 2);
        context.fill();
      }
      if (!reduced.matches) frame = requestAnimationFrame(render);
      else frame = 0;
    };

    const start = () => {
      if (frame || reduced.matches) return;
      frame = requestAnimationFrame(render);
    };
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    const onReducedChange = () => {
      // Le rendu statique reste dessiné une fois, sans boucle.
      stop();
      render(performance.now());
      stop();
    };

    resize();
    onScroll();
    onReducedChange();
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    reduced.addEventListener?.("change", onReducedChange);

    return () => {
      stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.removeEventListener?.("change", onReducedChange);
    };
  }, []);

  return <canvas ref={canvasRef} className="mp-cinema" aria-hidden="true" />;
}
