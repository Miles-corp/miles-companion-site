import { useEffect, useRef } from "react";
import "./light-rays.css";

/**
 * Champ de lumière conique (Light Rays) : une source unique située en haut de
 * l'écran projette un cône volumétrique vers le bas, avec des faisceaux doux
 * qui s'ouvrent depuis le même sommet. Aucun rayon diagonal isolé.
 *
 * Rendu Canvas 2D (léger, sans WebGL) : dégradé radial depuis le sommet,
 * faisceaux modulés lentement, brume conique et fines poussières lumineuses.
 */

const TONES = {
  blue: {
    core: [215, 242, 255],
    mid: [108, 176, 255],
    deep: [58, 108, 250],
    accent: [142, 112, 255],
  },
  violet: {
    core: [238, 226, 255],
    mid: [168, 138, 255],
    deep: [92, 88, 255],
    accent: [92, 196, 255],
  },
  white: {
    core: [255, 255, 255],
    mid: [205, 228, 255],
    deep: [150, 190, 255],
    accent: [190, 210, 255],
  },
} as const;

type Tone = keyof typeof TONES;

const BEAMS = [
  { c: -0.64, w: 0.075, s: 0.5, ph: 0.2, sp: 0.16 },
  { c: -0.42, w: 0.06, s: 0.78, ph: 1.8, sp: 0.12 },
  { c: -0.17, w: 0.095, s: 1.0, ph: 3.2, sp: 0.1 },
  { c: 0.03, w: 0.14, s: 0.42, ph: 1.1, sp: 0.08 },
  { c: 0.2, w: 0.07, s: 0.82, ph: 4.5, sp: 0.14 },
  { c: 0.43, w: 0.065, s: 0.68, ph: 2.4, sp: 0.11 },
  { c: 0.65, w: 0.08, s: 0.48, ph: 5.7, sp: 0.17 },
];

const CONE = 0.62; // demi-angle du cône (radians)
const SLICES = 170;

interface Dust {
  u: number;
  r: number;
  speed: number;
  size: number;
  phase: number;
  twinkle: number;
}

const DUST: Dust[] = Array.from({ length: 42 }, (_, index) => {
  const seed = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  const rand = (n: number) => {
    const value = Math.sin(seed * (n + 1.37)) * 43758.5453;
    return value - Math.floor(value);
  };
  return {
    u: (rand(1) - 0.5) * 1.5,
    r: rand(2),
    speed: 0.012 + rand(3) * 0.022,
    size: 0.7 + rand(4) * 1.15,
    phase: rand(5) * Math.PI * 2,
    twinkle: 0.6 + rand(6) * 1.8,
  };
});

const rgba = (rgb: readonly number[], alpha: number) =>
  `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;

export function LightRays({
  className = "",
  tone = "blue",
  opacity = 1,
}: {
  className?: string;
  tone?: Tone;
  opacity?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    const palette = TONES[tone] ?? TONES.blue;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf = 0;
    let running = false;
    let startTime = 0;

    const resize = () => {
      const rect = host.getBoundingClientRect();
      width = Math.max(1, rect.width || window.innerWidth || 1280);
      height = Math.max(1, rect.height || window.innerHeight || 720);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (time: number) => {
      if (width <= 1 || height <= 1) return;
      const w = width;
      const h = height;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      const cx = w * 0.5;
      const ay = -h * 0.14;
      const bottom = h - ay;
      const maxRadius = bottom * 1.1;

      // Grand cône de brume douce : le faisceau s'ouvre depuis le sommet.
      const coneGradient = ctx.createRadialGradient(cx, ay, 0, cx, ay, maxRadius);
      coneGradient.addColorStop(0, rgba(palette.core, 0.98));
      coneGradient.addColorStop(0.16, rgba(palette.mid, 0.82));
      coneGradient.addColorStop(0.42, rgba(palette.mid, 0.6));
      coneGradient.addColorStop(0.68, rgba(palette.deep, 0.36));
      coneGradient.addColorStop(0.86, rgba(palette.deep, 0.16));
      coneGradient.addColorStop(1, rgba(palette.deep, 0));

      // Faisceaux internes : tous partent du même sommet, répartis dans le cône.
      for (let index = 0; index < SLICES; index += 1) {
        const u = -1 + (2 * (index + 0.5)) / SLICES;
        const angle = u * CONE;
        const step = CONE / SLICES;
        const envelope = Math.exp(-Math.pow(u / 0.9, 4));

        let beams = 0;
        for (const beam of BEAMS) {
          const drift = Math.sin(time * beam.sp + beam.ph) * 0.035;
          const flicker = 0.74 + 0.26 * Math.sin(time * beam.sp * 1.7 + beam.ph * 1.3);
          const d = (u - (beam.c + drift)) / beam.w;
          beams += beam.s * flicker * Math.exp(-0.5 * d * d);
        }

        const intensity = Math.min(0.42, envelope * (0.075 + beams * 0.4));
        if (intensity < 0.004) continue;

        const a0 = angle - step;
        const a1 = angle + step;
        const reach = h * 1.9;
        const dx0 = Math.sin(a0) * reach;
        const dy0 = Math.cos(a0) * reach;
        const dx1 = Math.sin(a1) * reach;
        const dy1 = Math.cos(a1) * reach;

        ctx.beginPath();
        ctx.moveTo(cx, ay);
        ctx.lineTo(cx + dx0, ay + dy0);
        ctx.lineTo(cx + dx1, ay + dy1);
        ctx.closePath();
        ctx.globalAlpha = intensity;
        ctx.fillStyle = coneGradient;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Source lumineuse en haut de l'écran (halo elliptique doux).
      ctx.save();
      ctx.translate(cx, -h * 0.03);
      ctx.scale(1, 0.5);
      const sourceRadius = Math.max(w * 0.48, h * 0.5);
      const source = ctx.createRadialGradient(0, 0, 0, 0, 0, sourceRadius);
      source.addColorStop(0, rgba(palette.core, 0.85));
      source.addColorStop(0.2, rgba(palette.mid, 0.5));
      source.addColorStop(0.48, rgba(palette.deep, 0.22));
      source.addColorStop(1, rgba(palette.deep, 0));
      ctx.fillStyle = source;
      ctx.beginPath();
      ctx.arc(0, 0, sourceRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Poussières lumineuses qui montent doucement dans le cône.
      for (const particle of DUST) {
        const travel = (particle.r + time * particle.speed) % 1;
        const distance = travel * maxRadius;
        const angle = particle.u * CONE;
        const x = cx + Math.sin(angle) * distance;
        const y = ay + Math.cos(angle) * distance;
        if (y < -8 || y > h + 8 || x < -8 || x > w + 8) continue;
        const fade = Math.sin(travel * Math.PI);
        const twinkle = 0.55 + 0.45 * Math.sin(time * particle.twinkle + particle.phase);
        const alpha = fade * twinkle * 0.3;
        if (alpha < 0.02) continue;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = rgba(palette.core, 1);
        ctx.beginPath();
        ctx.arc(x, y, particle.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const frame = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      draw((now - startTime) / 1000);
    };

    const start = () => {
      if (running) return;
      running = true;
      startTime = performance.now();
      if (reduce?.matches) {
        draw(0);
        running = false;
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    resize();
    draw(0);

    const onResize = () => {
      resize();
      draw(reduce?.matches ? 0 : (performance.now() - startTime) / 1000);
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        start();
      }
    };
    const onReduceChange = () => {
      stop();
      resize();
      if (reduce?.matches) draw(0);
      else start();
    };

    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
    observer?.observe(host);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    reduce?.addEventListener?.("change", onReduceChange);
    start();

    return () => {
      stop();
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      reduce?.removeEventListener?.("change", onReduceChange);
    };
  }, [tone]);

  return (
    <div
      ref={hostRef}
      className={`light-rays ${className}`.trim()}
      style={{ opacity }}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="light-rays__canvas" />
    </div>
  );
}
