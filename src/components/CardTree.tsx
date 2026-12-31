import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { FOUNDERS } from "../content/founders";
import { fetchCards } from "../lib/publicApi";
import type { CardTreeData, SupporterCardData } from "../lib/publicApi";
import { onIdentity, onVotes } from "../lib/publicEvents";

const MAX_LEGEND = 24;
const MAX_FLOAT_CARDS = 5;

export interface CardTreeState {
  cards: SupporterCardData[];
  total: number;
  state: "loading" | "ready" | "error";
  legend: SupporterCardData[];
}

function pseudoOf(card: SupporterCardData): string {
  return card.pseudo?.trim() || "Soutien MILES";
}

/** Charge l'arborescence publique une seule fois et la resynchronise sur vote/identité. */
export function useCardTreeData(): CardTreeState {
  const [data, setData] = useState<CardTreeData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    try {
      const next = await fetchCards();
      setData(next);
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    void load();
    const offVotes = onVotes(() => void load());
    const offIdentity = onIdentity(() => void load());
    return () => {
      offVotes();
      offIdentity();
    };
  }, [load]);

  const cards = useMemo(() => data?.cards ?? [], [data]);
  const total = data?.total ?? 0;
  const legend = useMemo(() => cards.slice(-MAX_LEGEND).reverse(), [cards]);

  return { cards, total, state, legend };
}

const FLOAT_POSITIONS = [
  { fx: "62%", fy: "27%", fr: "-3deg" },
  { fx: "82%", fy: "34%", fr: "3deg" },
  { fx: "70%", fy: "44%", fr: "2deg" },
  { fx: "87%", fy: "52%", fr: "-2deg" },
  { fx: "60%", fy: "43%", fr: "-3deg" },
];

function floatStyle(pos: { fx: string; fy: string; fr: string }): CSSProperties {
  return { "--fx": pos.fx, "--fy": pos.fy, "--fr": pos.fr } as CSSProperties;
}

/**
 * Cartes réelles en DOM/SVG (aucun WebGL) : fondateurs + dernières cartes,
 * affichées autour de l'arbre pré-rendu quand l'acte 2 est visible.
 * Décoratif (aria-hidden) : la légende accessible reste dans CardTreeInfo.
 */
function CardTreeFloatingCards({ data }: { data: CardTreeState }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const target = document.getElementById("arborescence");
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setVisible(entry.isIntersecting);
      },
      { threshold: 0.08, rootMargin: "-8% 0px -8% 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  if (data.state !== "ready") return null;
  const latest = data.cards.slice(-MAX_FLOAT_CARDS).reverse();
  return (
    <div className={`mp-tree-floating${visible ? " is-visible" : ""}`} aria-hidden="true">
      {FOUNDERS.map((founder, i) => (
        <article
          key={founder.id}
          className={`mp-tree-float-card mp-tree-float-card--founder mp-tree-float-card--${founder.accent}`}
          style={floatStyle({ fx: i === 0 ? "59%" : "79%", fy: "63%", fr: i === 0 ? "-4deg" : "4deg" })}
        >
          <span className="mp-tree-float-kicker">MILES · CARTE DE SOUTIEN</span>
          <strong>{founder.name}</strong>
          <small>
            {founder.role} · {founder.cardNumber}
          </small>
        </article>
      ))}
      {latest.length === 0 ? (
        <article className="mp-tree-float-card mp-tree-float-card--empty" style={floatStyle({ fx: "69%", fy: "40%", fr: "2deg" })}>
          <span className="mp-tree-float-kicker">VOTRE VOIX DANS LE PROJET</span>
          <strong>Votre carte</strong>
          <small>La première carte de l'arbre</small>
        </article>
      ) : (
        latest.map((card, i) => (
          <article key={card.number} className="mp-tree-float-card" style={floatStyle(FLOAT_POSITIONS[i])}>
            <span className="mp-tree-float-kicker">{card.number}</span>
            <strong>{pseudoOf(card)}</strong>
            <small>Carte de soutien MILES</small>
          </article>
        ))
      )}
    </div>
  );
}

const PARTICLES = Array.from({ length: 16 }, (_, i) => {
  const a = (i * 2.39996) % (Math.PI * 2);
  return {
    x: `${(12 + ((i * 37) % 76)).toFixed(1)}%`,
    y: `${(18 + ((i * 53) % 66)).toFixed(1)}%`,
    s: `${(3 + (i % 4) * 1.4).toFixed(1)}px`,
    d: `${(9 + (i % 5) * 2.2).toFixed(1)}s`,
    delay: `${(-(i % 7) * 1.3).toFixed(1)}s`,
    dx: `${(Math.cos(a) * 18).toFixed(0)}px`,
    dy: `${(-12 - (i % 3) * 8).toFixed(0)}px`,
  };
});

function PhotoAtmosphere() {
  return (
    <div className="mp-photo-particles" aria-hidden="true">
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className="mp-photo-particle"
          style={
            {
              "--px": p.x,
              "--py": p.y,
              "--ps": p.s,
              "--pd": p.d,
              "--pdelay": p.delay,
              "--pdx": p.dx,
              "--pdy": p.dy,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/**
 * Fond photographique animé plein écran permanent (nuit + jour en fondu) :
 * photo réelle Poly Haven (forêt de pins brumeuse), 0 WebGL. Animation
 * photographique : Ken Burns lent, brume et rayons lumineux dérivants,
 * poussières/lucioles, couche de profondeur floue en parallaxe inverse.
 * La version jour n'est chargée qu'au moment où la carte du visiteur existe.
 */
export function CardTreeBackdrop({ data, day }: { data: CardTreeState; day: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [dayReady, setDayReady] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      root.style.setProperty("--mp-tree-progress", "0");
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, window.scrollY / max));
      root.style.setProperty("--mp-tree-progress", p.toFixed(3));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={`mp-tree-backdrop mp-tree-backdrop--image${imgFailed ? " mp-tree-backdrop--fallback" : ""}`}
      data-day={day ? "true" : "false"}
      aria-hidden="true"
    >
      <div className="mp-tree-layer mp-tree-layer--night">
        <img
          src="/forest/forest-night.webp"
          srcSet="/forest/forest-night-sm.webp 1280w, /forest/forest-night.webp 2400w"
          sizes="100vw"
          alt=""
          draggable={false}
          decoding="async"
          fetchPriority="high"
          onError={() => setImgFailed(true)}
        />
      </div>
      {day ? (
        <div className={`mp-tree-layer mp-tree-layer--day${dayReady ? " is-ready" : ""}`}>
          <img
            src="/forest/forest-day.webp"
            srcSet="/forest/forest-day-sm.webp 1280w, /forest/forest-day.webp 2400w"
            sizes="100vw"
            alt=""
            draggable={false}
            decoding="async"
            onLoad={() => setDayReady(true)}
          />
        </div>
      ) : null}
      <div className="mp-tree-fg mp-tree-fg--night" aria-hidden="true">
        <img
          src="/forest/forest-night.webp"
          srcSet="/forest/forest-night-sm.webp 1280w, /forest/forest-night.webp 2400w"
          sizes="100vw"
          alt=""
          draggable={false}
          decoding="async"
        />
      </div>
      {day && dayReady ? (
        <div className="mp-tree-fg mp-tree-fg--day is-ready" aria-hidden="true">
          <img
            src="/forest/forest-day.webp"
            srcSet="/forest/forest-day-sm.webp 1280w, /forest/forest-day.webp 2400w"
            sizes="100vw"
            alt=""
            draggable={false}
            decoding="async"
          />
        </div>
      ) : null}
      <div className="mp-tree-mist mp-tree-mist--1" aria-hidden="true" />
      <div className="mp-tree-mist mp-tree-mist--2" aria-hidden="true" />
      <div className="mp-tree-rays" aria-hidden="true" />
      <PhotoAtmosphere />
      <div className="mp-tree-backdrop-scrim" />
      <CardTreeFloatingCards data={data} />
    </div>
  );
}

/** Compteur réel, état vide honnête et légende des dernières cartes (accessible). */
export function CardTreeInfo({ data }: { data: CardTreeState }) {
  const { state, total, legend } = data;
  const countLabel =
    state === "loading"
      ? "Chargement des cartes…"
      : state === "error"
        ? "Cartes momentanément indisponibles"
        : `${total} carte${total > 1 ? "s" : ""} créée${total > 1 ? "s" : ""}`;

  return (
    <div className="mp-tree-info">
      <div className="mp-tree-head">
        <p className="mp-tree-count" role="status" aria-live="polite">
          <span className="mp-tree-count-dot" aria-hidden="true" />
          {countLabel}
        </p>
      </div>

      {state === "ready" && total === 0 ? (
        <div className="mp-tree-empty">
          <p>Aucune carte de soutien publiée pour l'instant. La vôtre peut être la première.</p>
          <a className="mp-button mp-button--primary" href="#avis">
            Créer ma carte
          </a>
        </div>
      ) : null}

      {legend.length > 0 ? (
        <ul className="mp-tree-list" aria-label="Dernières cartes de soutien">
          {legend.map((card) => (
            <li key={card.number} className="mp-tree-item">
              <span className="mp-tree-item-dot" aria-hidden="true" />
              <strong>{pseudoOf(card)}</strong>
              <span className="mp-tree-item-number">{card.number}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
