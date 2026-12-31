import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { FOUNDERS } from "../content/founders";
import { fetchCards } from "../lib/publicApi";
import type { CardTreeData, SupporterCardData } from "../lib/publicApi";
import { onIdentity, onVotes } from "../lib/publicEvents";

const CardTree3D = lazy(() => import("./CardTree3D"));

const W = 960;
const H = 570;
const MAX_DISPLAY = 36;
const MAX_LEGEND = 24;

type Point = readonly [number, number];

const BRANCHES: ReadonlyArray<{ p0: Point; p1: Point; p2: Point }> = [
  { p0: [480, 432], p1: [280, 438], p2: [132, 318] },
  { p0: [480, 414], p1: [308, 304], p2: [218, 150] },
  { p0: [480, 402], p1: [480, 238], p2: [480, 86] },
  { p0: [480, 414], p1: [652, 304], p2: [742, 150] },
  { p0: [480, 432], p1: [680, 438], p2: [828, 318] },
];

const LEAF_COLORS = ["#7bb8ff", "#b79cff", "#6fe3ff", "#ffd27a", "#ff9bc3"];

function quad(p0: Point, p1: Point, p2: Point, t: number): [number, number] {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
  ];
}

interface Leaf {
  card: SupporterCardData;
  x: number;
  y: number;
  bx: number;
  by: number;
  color: string;
}

function buildLeaves(cards: SupporterCardData[]): Leaf[] {
  const display = cards.slice(-MAX_DISPLAY);
  const branchCounts = Array.from({ length: BRANCHES.length }, () => 0);
  for (let i = 0; i < display.length; i += 1) branchCounts[i % BRANCHES.length] += 1;
  const seen = Array.from({ length: BRANCHES.length }, () => 0);
  return display.map((card, i) => {
    const branch = i % BRANCHES.length;
    const rank = seen[branch];
    seen[branch] += 1;
    const total = branchCounts[branch];
    const t = total <= 1 ? 0.62 : 0.3 + (0.52 * rank) / (total - 1);
    const b = BRANCHES[branch];
    const [bx, by] = quad(b.p0, b.p1, b.p2, t);
    const dx = b.p2[0] - b.p0[0];
    const dy = b.p2[1] - b.p0[1];
    const len = Math.hypot(dx, dy) || 1;
    const side = rank % 2 === 0 ? 1 : -1;
    const offset = 11;
    return {
      card,
      bx,
      by,
      x: bx + (-dy / len) * offset * side,
      y: by + (dx / len) * offset * side,
      color: LEAF_COLORS[branch % LEAF_COLORS.length],
    };
  });
}

function pseudoOf(card: SupporterCardData): string {
  return card.pseudo?.trim() || "Soutien MILES";
}

function canUseWebGL3D(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    const canvas = document.createElement("canvas");
    const gl = window.WebGLRenderingContext
      ? (canvas.getContext("webgl2") || canvas.getContext("webgl"))
      : null;
    if (!gl) return false;
    // Libère immédiatement le contexte de test (évite un contexte WebGL fantôme).
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

class CardTreeErrorBoundary extends Component<
  { fallback: ReactNode; onError?: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(): void {
    this.props.onError?.();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function CardTreeSvg({ leaves, total }: { leaves: Leaf[]; total: number }) {
  return (
    <svg
      className="mp-tree-svg"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Arborescence des cartes de soutien MILES : ${total} carte${total > 1 ? "s" : ""} de soutien créée${total > 1 ? "s" : ""}, avec les cartes fondatrices de Stan et Adam.`}
    >
      <defs>
        <linearGradient id="mpTreeTrunk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8ab4ff" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.45" />
        </linearGradient>
        <radialGradient id="mpTreeNodeGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <path
        d="M480 536 C468 502 470 466 480 430"
        fill="none"
        stroke="url(#mpTreeTrunk)"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path d="M480 534 L432 520" fill="none" stroke="url(#mpTreeTrunk)" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M480 534 L528 520" fill="none" stroke="url(#mpTreeTrunk)" strokeWidth="3.2" strokeLinecap="round" />

      {BRANCHES.map((b, i) => (
        <path
          key={`branch-${i}`}
          d={`M${b.p0[0]} ${b.p0[1]} Q${b.p1[0]} ${b.p1[1]} ${b.p2[0]} ${b.p2[1]}`}
          fill="none"
          stroke={LEAF_COLORS[i % LEAF_COLORS.length]}
          strokeOpacity="0.34"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ))}

      {FOUNDERS.map((founder, i) => {
        const cx = i === 0 ? 432 : 528;
        const cy = 520;
        return (
          <g key={founder.id} className="mp-tree-founder">
            <circle cx={cx} cy={cy} r="30" fill="url(#mpTreeNodeGlow)" opacity="0.7" />
            <circle
              cx={cx}
              cy={cy}
              r="21"
              fill={founder.accent === "blue" ? "#3b82f6" : "#8b5cf6"}
              fillOpacity="0.9"
              stroke="#ffffff"
              strokeOpacity="0.55"
              strokeWidth="1.5"
            />
            <text x={cx} y={cy + 5} textAnchor="middle" className="mp-tree-initial">
              {founder.initial}
            </text>
            <text x={cx} y={cy + 48} textAnchor="middle" className="mp-tree-founder-label">
              {founder.name} · {founder.cardNumber}
            </text>
            <title>{`Carte fondatrice ${founder.name} (${founder.cardNumber}) — ${founder.role}`}</title>
          </g>
        );
      })}

      {total === 0 ? (
        <g className="mp-tree-slot">
          <path d="M480 430 C470 370 478 300 480 236" fill="none" stroke="#8ab4ff" strokeOpacity="0.28" strokeWidth="2" strokeDasharray="4 7" />
          <circle cx="480" cy="220" r="24" fill="rgba(90,167,255,0.08)" stroke="#8ab4ff" strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="4 6" />
          <text x="480" y="226" textAnchor="middle" className="mp-tree-slot-mark">?</text>
          <text x="480" y="270" textAnchor="middle" className="mp-tree-slot-label">Votre carte</text>
        </g>
      ) : null}

      {leaves.map((leaf) => (
        <g key={leaf.card.number} className="mp-tree-leaf">
          <line x1={leaf.bx} y1={leaf.by} x2={leaf.x} y2={leaf.y} stroke={leaf.color} strokeOpacity="0.45" strokeWidth="1.4" />
          <circle cx={leaf.x} cy={leaf.y} r="13" fill={leaf.color} fillOpacity="0.12" />
          <circle cx={leaf.x} cy={leaf.y} r="8" fill={leaf.color} stroke="#0b1020" strokeWidth="1.4" />
          <title>{`${pseudoOf(leaf.card)} — ${leaf.card.number}`}</title>
        </g>
      ))}
    </svg>
  );
}

export interface CardTreeState {
  cards: SupporterCardData[];
  total: number;
  state: "loading" | "ready" | "error";
  is3D: boolean;
  legend: SupporterCardData[];
}

/** Charge l'arborescence publique une seule fois et la resynchronise sur vote/identité. */
export function useCardTreeData(): CardTreeState {
  const [data, setData] = useState<CardTreeData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [is3D, setIs3D] = useState(false);

  useEffect(() => {
    const update = () => setIs3D(canUseWebGL3D());
    update();
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    mq?.addEventListener?.("change", update);
    return () => mq?.removeEventListener?.("change", update);
  }, []);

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

  return { cards, total, state, is3D, legend };
}

/**
 * Fond 3D plein écran permanent : forêt de nuit photoréaliste qui devient jour
 * quand la carte du visiteur est créée. Décoratif (le compteur et la légende
 * accessibles sont dans CardTreeInfo) ; repli SVG si WebGL/mouvement réduit.
 */
export function CardTreeBackdrop({ data, day }: { data: CardTreeState; day: boolean }) {
  const leaves = useMemo(() => buildLeaves(data.cards), [data.cards]);
  const [failed3D, setFailed3D] = useState(false);
  useEffect(() => {
    setFailed3D(false);
  }, [data.is3D]);
  const use3D = data.is3D && !failed3D;
  const svgFallback = <CardTreeSvg leaves={leaves} total={data.total} />;
  return (
    <div
      className={`mp-tree-backdrop${use3D ? " mp-tree-backdrop--3d" : " mp-tree-backdrop--svg"}`}
      data-day={day ? "true" : "false"}
      aria-hidden="true"
    >
      <div className="mp-tree-backdrop-scrim" />
      {use3D ? (
        <CardTreeErrorBoundary fallback={svgFallback} onError={() => setFailed3D(true)}>
          <Suspense fallback={null}>
            <CardTree3D
              cards={data.cards}
              total={data.total}
              day={day}
              onFallback={() => setFailed3D(true)}
            />
          </Suspense>
        </CardTreeErrorBoundary>
      ) : (
        svgFallback
      )}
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
        {total > MAX_DISPLAY ? (
          <p className="mp-tree-cap">Les {MAX_DISPLAY} cartes les plus récentes sont affichées.</p>
        ) : null}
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
