import { useEffect, useRef } from "react";

const WORDS = [
  "MILES",
  "ASSISTANT PERSONNEL",
  "MILES BOX",
  "MILES COMPANION",
  "CONSTRUIT PAR STAN & ADAM",
];

/**
 * Bandeau typographique dont la vitesse et le sens suivent le défilement
 * (inspiré de Scroll Velocity de React Bits). Décoratif, masqué aux lecteurs
 * d'écran ; figé en mouvement réduit.
 */
export function ScrollMarquee() {
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const track = trackRef.current;
    if (!track) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    let raf = 0;
    let last = performance.now();
    let lastScroll = window.scrollY;
    let offset = 0;
    let velocity = 0;
    let half = track.scrollWidth / 2;

    const measure = () => {
      half = track.scrollWidth / 2;
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const scroll = window.scrollY;
      const delta = scroll - lastScroll;
      lastScroll = scroll;
      const instant = Math.max(-1, Math.min(1, delta / 60));
      velocity += (instant - velocity) * (1 - Math.exp(-8 * dt));
      const speed = 26 + Math.abs(velocity) * 520;
      const direction = velocity < -0.02 ? -1 : 1;
      offset -= speed * direction * dt;
      if (half > 0) {
        offset = ((offset % half) + half) % half;
        if (offset > 0) offset -= half;
      }
      track.style.transform = `translate3d(${offset.toFixed(2)}px, 0, 0)`;
    };

    measure();
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, []);

  const sequence = [...WORDS, ...WORDS];
  return (
    <div className="mp-marquee" aria-hidden="true">
      <div className="mp-marquee-track" ref={trackRef}>
        {sequence.map((word, index) => (
          <span className="mp-marquee-item" key={`${word}-${index}`}>
            {word}
            <span className="mp-marquee-star">✦</span>
          </span>
        ))}
      </div>
    </div>
  );
}
