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
  demo?: boolean;
}

const DEMO_CARDS: SupporterCardData[] = [
  { number: "M-7K2P-9QX4", pseudo: "Camille", confirmedAt: 1798800000000 },
  { number: "M-3M8R-5TV2", pseudo: "Nicolas", confirmedAt: 1798803600000 },
  { number: "M-9H4L-2WX7", pseudo: "Léa", confirmedAt: 1798807200000 },
  { number: "M-5Q6D-8BN3", pseudo: "Thomas", confirmedAt: 1798810800000 },
  { number: "M-2F7S-4JY9", pseudo: "Inès", confirmedAt: 1798814400000 },
  { number: "M-8C3V-6KP1", pseudo: "Hugo", confirmedAt: 1798818000000 },
];

function pseudoOf(card: SupporterCardData): string {
  return card.pseudo?.trim() || "Soutien MILES";
}

/** Charge l'arborescence publique une seule fois et la resynchronise sur vote/identité. */
export function useCardTreeData(): CardTreeState {
  const [data, setData] = useState<CardTreeData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [demo, setDemo] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await fetchCards();
      const localPreview =
        typeof window !== "undefined" &&
        (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost");
      if (localPreview && next.total === 0) {
        setData({ cards: DEMO_CARDS, total: DEMO_CARDS.length });
        setDemo(true);
      } else {
        setData(next);
        setDemo(false);
      }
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

  return { cards, total, state, legend, demo };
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
export function CardTreeBackdrop({ day }: { day: boolean }) {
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
    </div>
  );
}

function LeafSprig({ className = "" }: { className?: string }) {
  return (
    <svg className={`mp-leaf-sprig${className ? ` ${className}` : ""}`} viewBox="0 0 120 80" aria-hidden="true">
      <path d="M4 76 C30 58 52 38 112 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M28 58 C22 42 30 28 44 24 C42 40 38 50 28 58Z" fill="currentColor" opacity="0.55" />
      <path d="M48 43 C42 28 50 16 64 12 C62 27 58 36 48 43Z" fill="currentColor" opacity="0.5" />
      <path d="M68 30 C64 18 72 8 84 6 C82 18 77 25 68 30Z" fill="currentColor" opacity="0.45" />
      <path d="M40 50 C54 50 64 56 68 68 C54 67 45 62 40 50Z" fill="currentColor" opacity="0.38" />
      <path d="M62 35 C76 35 85 41 90 52 C76 51 67 46 62 35Z" fill="currentColor" opacity="0.35" />
      <path d="M84 22 C96 22 104 27 108 36 C96 36 89 31 84 22Z" fill="currentColor" opacity="0.32" />
    </svg>
  );
}

/**
 * Clairière des cartes : les cartes réelles sont posées dans un panneau
 * naturel dédié (et non plus dispersées sur les arbres). DOM uniquement.
 */
export function CardTreeGrove({ data }: { data: CardTreeState }) {
  const latest = data.cards.slice(-MAX_FLOAT_CARDS).reverse();
  return (
    <section className="mp-card-grove" aria-label="Les cartes de soutien">
      <LeafSprig className="mp-card-grove-leaf mp-card-grove-leaf--a" />
      <LeafSprig className="mp-card-grove-leaf mp-card-grove-leaf--b" />
      <header className="mp-card-grove-head">
        <p className="mp-card-grove-kicker">Cartes de soutien</p>
        <h3>Les dernières cartes</h3>
        <p>
          Les cartes de Stan et Adam ouvrent la liste. Chaque avis vérifié ajoute la vôtre.
        </p>
        {data.demo ? (
          <p className="mp-card-grove-demo">Aperçu local — cartes de démonstration</p>
        ) : null}
      </header>
      <div className="mp-card-grove-track">
        {FOUNDERS.map((founder) => (
          <article
            key={founder.id}
            className={`mp-grove-card mp-grove-card--founder mp-grove-card--${founder.accent}`}
          >
            <span className="mp-grove-card-kicker">Racine · {founder.cardNumber}</span>
            <strong>{founder.name}</strong>
            <small>{founder.role}</small>
          </article>
        ))}
        {data.state === "loading" ? (
          <article className="mp-grove-card mp-grove-card--empty">
            <span className="mp-grove-card-kicker">Clairière</span>
            <strong>Chargement…</strong>
            <small>Les cartes arrivent.</small>
          </article>
        ) : null}
        {data.state === "error" ? (
          <article className="mp-grove-card mp-grove-card--empty">
            <span className="mp-grove-card-kicker">Clairière</span>
            <strong>Cartes indisponibles</strong>
            <small>Réessayez dans un instant.</small>
          </article>
        ) : null}
        {data.state === "ready" && latest.length === 0 ? (
          <article className="mp-grove-card mp-grove-card--empty">
            <span className="mp-grove-card-kicker">Votre voix dans le projet</span>
            <strong>La première carte</strong>
            <small>Donnez votre avis : elle poussera ici.</small>
          </article>
        ) : null}
        {data.state === "ready"
          ? latest.map((card) => (
              <article key={card.number} className="mp-grove-card">
                <span className="mp-grove-card-kicker">{card.number}</span>
                <strong>{pseudoOf(card)}</strong>
                <small>Carte de soutien MILES</small>
              </article>
            ))
          : null}
      </div>
    </section>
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
        : `${total} carte${total > 1 ? "s" : ""}${data.demo ? " (aperçu local)" : ` créée${total > 1 ? "s" : ""}`}`;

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
            Donner mon avis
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
