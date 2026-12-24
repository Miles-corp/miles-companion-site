import { useEffect, useRef } from "react";
import type { CSSProperties, MutableRefObject } from "react";
import { gsap } from "gsap";
import { BOX_CALLOUTS } from "../../content/boxCallouts";
import type { BoxAnchorMap } from "../../lib/boxAnchors";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Overlay de légendes « façon SVT » : de fins traits relient chaque libellé à
 * son point d'ancrage sur le boîtier. Les positions sont mises à jour à
 * chaque image à partir des ancrages projetés par BoxStage (aucun re-render
 * React par image). Les entrées/sorties sont animées avec GSAP : le trait se
 * trace, le texte coulisse depuis la marge, puis sort par le même côté.
 */
export function BoxCalloutLayer({
  anchorsRef,
  activeStep,
  mode = "preview",
  label = "Légendes du boîtier",
}: {
  anchorsRef?: MutableRefObject<BoxAnchorMap>;
  /** Étape active (0, 1, 2) ; `null` affiche toutes les légendes. */
  activeStep: number | null;
  mode?: "preview" | "scroll" | "static";
  label?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const prevActiveRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = requestAnimationFrame(update);
      const root = rootRef.current;
      if (!root) return;
      const rootRect = root.getBoundingClientRect();
      if (rootRect.width <= 0 || rootRect.height <= 0) return;
      const scope = root.parentElement;
      const stage = scope?.querySelector<HTMLElement>(".mp-box-stage") ?? null;
      const stageRect = stage?.getBoundingClientRect() ?? null;
      const anchors = anchorsRef?.current;
      const compact = rootRect.width < 860;

      for (const callout of BOX_CALLOUTS) {
        const el = itemsRef.current[callout.id];
        if (!el) continue;
        const live = anchors?.[callout.anchor];
        const nx = live && live.visible ? live.x : callout.fallbackX;
        const ny = live && live.visible ? live.y : callout.fallbackY;
        let px: number;
        let py: number;
        if (stageRect && stageRect.width > 0 && stageRect.height > 0) {
          px = stageRect.left - rootRect.left + nx * stageRect.width;
          py = stageRect.top - rootRect.top + ny * stageRect.height;
        } else {
          px = nx * rootRect.width;
          py = ny * rootRect.height;
        }
        // Libellés posés dans les marges gauche/droite (colonnes fixes) :
        // le trait fin relie le point d'ancrage 3D au bord du libellé.
        const labelX = compact
          ? callout.side === "left"
            ? 0.37
            : 0.63
          : callout.labelX;
        const labelY = compact ? Math.min(0.78, Math.max(0.12, callout.labelY)) : callout.labelY;
        const lx = labelX * rootRect.width;
        const ly = labelY * rootRect.height;
        const dx = lx - px;
        const dy = ly - py;
        const len = Math.hypot(dx, dy);
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
        el.style.setProperty("--dx", `${dx.toFixed(1)}px`);
        el.style.setProperty("--dy", `${dy.toFixed(1)}px`);
        el.style.setProperty("--len", `${len.toFixed(1)}px`);
        el.style.setProperty("--angle", `${angle.toFixed(2)}deg`);
      }
    };
    raf = requestAnimationFrame(update);
    return () => cancelAnimationFrame(raf);
  }, [anchorsRef]);

  // Entrées / sorties fluides des légendes à chaque changement d'étape.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const reduced = prefersReducedMotion();
    const activeIds = new Set(
      BOX_CALLOUTS.filter(
        (callout) => activeStep === null || callout.steps.includes(activeStep),
      ).map((callout) => callout.id),
    );
    const previous = prevActiveRef.current;
    const tweens: gsap.core.Tween[] = [];

    BOX_CALLOUTS.forEach((callout, index) => {
      const el = itemsRef.current[callout.id];
      if (!el) return;
      const content = el.querySelector<HTMLElement>(".mp-callout-content");
      const leaderFill = el.querySelector<HTMLElement>(".mp-callout-leader-fill");
      const underline = el.querySelector<HTMLElement>(".mp-callout-underline");
      const pin = el.querySelector<HTMLElement>(".mp-callout-pin");
      const isActive = activeIds.has(callout.id);
      const wasActive = previous.has(callout.id);
      const fromX = callout.side === "left" ? -18 : 18;

      if (reduced) {
        gsap.killTweensOf([el, content, leaderFill, underline, pin].filter(Boolean));
        gsap.set(el, { autoAlpha: isActive ? 1 : 0 });
        if (content) gsap.set(content, { x: 0, opacity: 1 });
        if (leaderFill) gsap.set(leaderFill, { scaleX: 1 });
        if (underline) gsap.set(underline, { scaleX: 1 });
        if (pin) gsap.set(pin, { scale: 1, opacity: 1 });
        return;
      }

      gsap.killTweensOf([el, content, leaderFill, underline, pin].filter(Boolean));

      if (isActive && !wasActive) {
        // Entrée : le trait se trace depuis l'ancrage, le texte coulisse
        // depuis la marge et le point d'ancrage apparaît en dernier.
        const delay = index * 0.06;
        gsap.set(el, { autoAlpha: 1 });
        if (pin) {
          gsap.set(pin, { scale: 0.3, opacity: 0 });
          tweens.push(
            gsap.to(pin, { scale: 1, opacity: 1, duration: 0.45, ease: "back.out(2)", delay }),
          );
        }
        if (leaderFill) {
          gsap.set(leaderFill, { scaleX: 0 });
          tweens.push(
            gsap.to(leaderFill, { scaleX: 1, duration: 0.62, ease: "power3.out", delay }),
          );
        }
        if (content) {
          gsap.set(content, { x: fromX, opacity: 0 });
          tweens.push(
            gsap.to(content, {
              x: 0,
              opacity: 1,
              duration: 0.6,
              ease: "power3.out",
              delay: delay + 0.05,
            }),
          );
        }
        if (underline) {
          gsap.set(underline, { scaleX: 0 });
          tweens.push(
            gsap.to(underline, { scaleX: 1, duration: 0.55, ease: "power2.out", delay: delay + 0.16 }),
          );
        }
      } else if (!isActive && wasActive) {
        // Sortie : le texte et le trait repartent vers leur marge.
        if (content) {
          tweens.push(
            gsap.to(content, { x: fromX * 0.8, opacity: 0, duration: 0.32, ease: "power2.in" }),
          );
        }
        if (leaderFill) {
          tweens.push(gsap.to(leaderFill, { scaleX: 0, duration: 0.3, ease: "power2.in" }));
        }
        if (underline) {
          tweens.push(gsap.to(underline, { scaleX: 0, duration: 0.28, ease: "power2.in" }));
        }
        if (pin) {
          tweens.push(gsap.to(pin, { scale: 0.3, opacity: 0, duration: 0.28, ease: "power2.in" }));
        }
        tweens.push(gsap.to(el, { autoAlpha: 0, duration: 0.34, delay: 0.04, ease: "power1.in" }));
      } else if (isActive) {
        // Déjà visible : on s'assure simplement que tout est dans son état final.
        gsap.set(el, { autoAlpha: 1 });
        if (content) gsap.set(content, { x: 0, opacity: 1 });
        if (leaderFill) gsap.set(leaderFill, { scaleX: 1 });
        if (underline) gsap.set(underline, { scaleX: 1 });
        if (pin) gsap.set(pin, { scale: 1, opacity: 1 });
      } else {
        gsap.set(el, { autoAlpha: 0 });
      }
    });

    prevActiveRef.current = activeIds;

    return () => {
      for (const tween of tweens) tween.kill();
    };
  }, [activeStep]);

  return (
    <div
      ref={rootRef}
      className={`mp-callout-layer mp-callout-layer--${mode}`}
      data-step={activeStep === null ? "all" : String(activeStep)}
      role="group"
      aria-label={label}
    >
      {BOX_CALLOUTS.map((callout, index) => (
        <div
          key={callout.id}
          ref={(el) => {
            itemsRef.current[callout.id] = el;
          }}
          className="mp-callout"
          data-callout={callout.id}
          data-steps={callout.steps.join(" ")}
          data-side={callout.side}
          style={{ "--i": index } as CSSProperties}
        >
          <span className="mp-callout-pin" aria-hidden="true" />
          <span className="mp-callout-leader" aria-hidden="true">
            <span className="mp-callout-leader-fill" />
          </span>
          <span className="mp-callout-label">
            <span className="mp-callout-content">
              <span className="mp-callout-index" aria-hidden="true">
                {callout.index}
              </span>
              <strong>{callout.title}</strong>
              <em>{callout.detail}</em>
              <span className="mp-callout-underline" aria-hidden="true" />
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}
