import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowDown, ChevronRight, Handshake } from "lucide-react";
import { BoxFilm } from "../components/BoxFilm";
import { BoxStage } from "../components/BoxStage";
import { ControlBoxButton } from "../components/ControlBoxButton";
import { FilmAtmosphere } from "../components/cinematic/FilmAtmosphere";
import { ScrollMarquee } from "../components/cinematic/ScrollMarquee";
import { CurtainReveal } from "../components/opening/CurtainReveal";
import { LightRays } from "../components/fx/LightRays";
import { FounderPair, FounderRef } from "../components/FounderCard";
import StarBorder from "../components/fx/StarBorder/StarBorder";
import ElectricBorder from "../components/fx/ElectricBorder/ElectricBorder";
import FoldText from "../components/fx/FoldText/FoldText";
import { PublicFooter, PublicHeader, ShareButton } from "../components/PublicChrome";
import { SupportCta } from "../components/SupportCta";
import { IdeaBoard } from "../components/IdeaBoard";
import { ThirdCardReveal } from "../components/ThirdCardReveal";
import { SUPPORT_COPY } from "../content/support";
import { useEntrance, useScrollReveal } from "../lib/motion";
import { motionStyle } from "../lib/motionTokens";
import { scrollToElement } from "../lib/film";
import { useFilmEffects, useFilmScroll } from "../lib/useFilm";
import { startGuidedStory } from "../lib/guidedScroll";
import { PAGE_DESCRIPTION, PAGE_TITLE, ogImageFor } from "../content/presentation";
import { applySeo, siteBase } from "../lib/seo";
import "./presentation.css";
import "./cinematic.css";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

const PROJECT_STATUS = [
  {
    label: "Aujourd'hui",
    tone: "now",
    text: "Prototype fonctionnel : échanges textuels et mémoire.",
  },
  {
    label: "En cours",
    tone: "wip",
    text: "Assemblage de la Miles Box et développement de Miles Companion.",
  },
  {
    label: "Prochainement",
    tone: "next",
    text: "Actions sur l'ordinateur, annoncées pour une prochaine mise à jour.",
  },
  {
    label: "Pas encore",
    tone: "later",
    text: "Fonctions vocales non commencées ; caméra et actions physiques non opérationnelles.",
  },
] as const;

/**
 * Page publique MILES : ouverture, héros 3D sur fond de soie lumineuse,
 * récit en cinq séquences, chapitre film de la Miles Box (le défilement
 * pilote la caméra et l'ouverture du couvercle), architecture, écosystème et
 * invitation à soutenir le projet.
 */
export function PresentationPage() {
  const location = useLocation();
  const reduceMotion = usePrefersReducedMotion();
  const worldRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [gate, setGate] = useState(true);
  const [curtainDone, setCurtainDone] = useState(false);
  const [growing, setGrowing] = useState(false);
  // Passe à vrai quand la séquence Box + logo est terminée : la page se
  // révèle et le héros entre en scène à ce moment précis (continuité).
  const [revealed, setRevealed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [guided, setGuided] = useState(false);
  const guidedRef = useRef<{ stop: () => void } | null>(null);
  const gateActive = !ready || gate;
  const heroEntered = useEntrance(ready && (!gate || revealed));
  const filmReady = ready && !gate;
  useScrollReveal();
  useFilmScroll(filmReady);
  useFilmEffects(filmReady);

  useEffect(() => {
    return () => {
      guidedRef.current?.stop();
      guidedRef.current = null;
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    if (initialEntryRef.current && location.hash) {
      window.history.replaceState(null, "", `${location.pathname}${location.search}`);
    }
  }, [location.hash, location.pathname, location.search]);

  useEffect(() => {
    const base = siteBase();
    applySeo({
      title: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      canonical: `${base}/`,
      image: ogImageFor(base),
    });
    const theme = document.querySelector('meta[name="theme-color"]');
    const previous = theme?.getAttribute("content") ?? null;
    theme?.setAttribute("content", "#040506");
    return () => {
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
  }, []);

  // Préchargement : on attend la police, le chargement de la page et deux
  // images d'animation avant de lancer l'ouverture (toutes les animations sont
  // prêtes : Liquid Chrome, fonds, cartes, sons).
  useEffect(() => {
    let cancelled = false;
    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 220));
    const fonts = document.fonts?.ready ?? Promise.resolve();
    const loaded =
      document.readyState === "complete"
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, 1800);
            window.addEventListener(
              "load",
              () => {
                window.clearTimeout(timer);
                resolve();
              },
              { once: true },
            );
          });
    const preload = (src: string) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = src;
      });
    void Promise.all([
      fonts,
      loaded,
      minDelay,
      preload("/assets/img/box-hero-transparent-960.webp"),
      preload("/assets/miles-logo-64.png"),
    ])
      .then(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
      )
      .then(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Barre du navigateur sombre pendant l'ouverture (le portail est noir).
  useEffect(() => {
    if (!gateActive) return undefined;
    const theme = document.querySelector('meta[name="theme-color"]');
    const previous = theme?.getAttribute("content") ?? null;
    theme?.setAttribute("content", "#040506");
    return () => {
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
  }, [gateActive]);

  // Le focus est posé après le rendu qui retire le portail et son `inert`.
  const focusRequested = useRef(false);
  const initialEntryRef = useRef(location.key === "default");
  useEffect(() => {
    if (!ready || gate || !focusRequested.current) return undefined;
    focusRequested.current = false;
    const frame = requestAnimationFrame(() => {
      document.getElementById("mp-hero-title")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, gate]);

  const focusTitle = useCallback(() => {
    focusRequested.current = true;
  }, []);

  // Retire les styles posés par la timeline GSAP sur l'enveloppe du site et
  // le fond neutre (sinon la miniature resterait figée après l'ouverture).
  const clearOpeningTransition = useCallback(() => {
    const world = worldRef.current;
    if (world) {
      world.classList.remove("mp-world--miniature", "mp-world--reveal");
      world.removeAttribute("style");
    }
    const backdrop = backdropRef.current;
    if (backdrop) {
      backdrop.classList.remove("is-active");
      backdrop.removeAttribute("style");
    }
  }, []);

  // L'ouverture commence : la page est déjà prête derrière.
  const handleReveal = useCallback(() => {
    /* la scène pupitre/box/logo est retirée du site (voir docs/IDEE_SEQUENCE_PUPITRE_LOGO.txt) */
  }, []);

  // Le contenu reste caché (mp--behind) pendant presque toute l'ouverture,
  // puis apparaît en miniature et grandit jusqu'à plein écran.
  const handleAlmostOpen = useCallback(() => {
    setRevealed(true);
    // Le site apparaît en miniature puis grandit jusqu'à plein écran.
    setGrowing(!reduceMotion);
  }, [reduceMotion]);

  const handleCurtainFinished = useCallback(() => {
    clearOpeningTransition();
    setCurtainDone(true);
    setRevealed(true);
    setGate(false);
    setGrowing(false);
    setAnnouncement("Contenu principal affiché.");
    if (initialEntryRef.current) window.scrollTo(0, 0);
    focusTitle();
  }, [clearOpeningTransition, focusTitle]);

  // « Aller au contenu » : sortie immédiate vers le contenu.
  const handleSkip = useCallback(() => {
    clearOpeningTransition();
    setCurtainDone(true);
    setRevealed(true);
    setGate(false);
    setGrowing(false);
    focusTitle();
  }, [clearOpeningTransition, focusTitle]);

  // « Découvrir le récit » : visite guidée à vitesse adaptée (accélérations
  // et ralentissements aux entrées de chapitres, traversée lente du film 3D),
  // interruptible au moindre geste de l'utilisateur.
  const handleDiscover = useCallback((event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (guidedRef.current) {
      guidedRef.current.stop();
      guidedRef.current = null;
      setGuided(false);
      return;
    }
    if (reduceMotion) {
      const target = document.getElementById("recit");
      if (target) scrollToElement(target, -72);
      return;
    }
    const run = startGuidedStory({
      onEnd: () => {
        guidedRef.current = null;
        setGuided(false);
      },
    });
    guidedRef.current = run;
    setGuided(true);
  }, [reduceMotion]);

  // Défilement vers une section demandée par l'URL (/#recit, /#miles-box…).
  const hash = location.hash;
  const locationKey = location.key;
  useEffect(() => {
    if (!ready || gate || !hash) return undefined;
    // À l'ouverture initiale, on reste toujours sur la première page.
    if (initialEntryRef.current) {
      window.scrollTo(0, 0);
      return undefined;
    }
    const id = decodeURIComponent(hash.slice(1));
    if (!id) return undefined;
    const frame = requestAnimationFrame(() => {
      scrollToElement(id, -72);
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, gate, hash, locationKey]);

  // Le boîtier 3D démarre son chargement dès que la page se dévoile.
  const stageDeferred = !ready || !revealed;

  const mainClass = [
    "mp",
    "mp-film",
    gateActive && !revealed ? "mp--behind" : "",
  ]
    .filter(Boolean)
    .join(" ");
  // Tout le site (fond Liquid Chrome + contenu) grandit ensemble dans une
  // même enveloppe : la miniature contient déjà le bel arrière-plan.
  const worldClass = ["mp-world", growing ? "mp-world--miniature" : ""]
    .filter(Boolean)
    .join(" ");
  // Tokens de mouvement partagés.
  const mainStyle = motionStyle() as CSSProperties;

  return (
    <>
      <div className="mv-sr" role="status" aria-live="polite">
        {announcement}
      </div>
      <div
        className={`mp-opening-backdrop${growing ? " is-active" : ""}`}
        ref={backdropRef}
        aria-hidden="true"
      />
      <div className={worldClass} ref={worldRef}>
      <FilmAtmosphere variant="blue" />
      <main
        id="mp-contenu"
        className={mainClass}
        data-entered={heroEntered ? "true" : undefined}
        style={mainStyle}
        inert={gateActive ? true : undefined}
        aria-hidden={gateActive ? true : undefined}
      >
        <a className="mp-skip" href="#mp-hero">
          Aller au contenu
        </a>
        <PublicHeader variant="home" />

        <section id="mp-hero" className="mp-hero mp-film-hero" aria-labelledby="mp-hero-title" data-score-section="intro">
          <div className="mp-hero-rays" aria-hidden="true">
            <LightRays tone="blue" />
          </div>
          <div className="mp-wrap mp-hero-copy">
            <p className="mp-eyebrow">MILES · Assistant personnel</p>
            <h1 id="mp-hero-title" tabIndex={-1}>
              <span className="mp-hero-line mp-hero-line--1">
                <span>Deux idées.</span>
              </span>{" "}
              <span className="mp-hero-line mp-hero-line--2">
                <span>Une ambition commune.</span>
              </span>
            </h1>
            <p className="mp-lead">
              MILES rassemble une intelligence locale, un boîtier physique et une interface
              de contrôle. Un assistant personnel imaginé par Stan et Adam, encore en
              construction.
            </p>
            <div className="mp-actions">
              <StarBorder
                as="a"
                href="#recit"
                onClick={handleDiscover}
                color="#5aa7ff"
                trailColor="#a78bfa"
                backgroundColor="rgba(9,13,26,0.78)"
                textColor="#f4f2ec"
                borderColor="rgba(148,180,255,0.22)"
                radius={999}
                thickness={1}
                duration={5}
                trailLength={0.28}
                stars={1}
                glow={0.55}
                hover="lap"
                clickPulse
                theme="dark"
                className="mp-button mp-button--primary mp-star-cta"
                style={{ height: 48, padding: "0 22px", fontSize: 15, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 8 }}
              >
                {guided ? "Arrêter la lecture" : "Découvrir le récit"}
                <ArrowDown size={16} aria-hidden="true" />
              </StarBorder>
              <ControlBoxButton className="mp-button mp-button--secondary" />
              <Link className="mp-star-link" to="/carte">
                <StarBorder
                  as="span"
                  color="#c084fc"
                  trailColor="#00d1ff"
                  backgroundColor="rgba(24,12,44,0.82)"
                  textColor="#f4f2ec"
                  borderColor="rgba(192,132,252,0.3)"
                  radius={999}
                  thickness={1}
                  duration={4.5}
                  trailLength={0.32}
                  stars={2}
                  glow={0.65}
                  hover="lap"
                  sparkle
                  clickPulse
                  theme="dark"
                  className="mp-button mp-button--primary mp-star-support"
                  style={{ height: 48, padding: "0 22px", fontSize: 15, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 8 }}
                >
                  Obtenir ma carte
                  <ChevronRight size={16} aria-hidden="true" />
                </StarBorder>
              </Link>
            </div>
          </div>
          <div className="mp-wrap mp-hero-stage">
            <BoxStage deferred={stageDeferred} reduceMotion={reduceMotion} />
          </div>
          <a className="mp-scroll-cue" href="#recit">
            <span className="mp-scroll-cue-line" aria-hidden="true" />
            <span>Défiler</span>
          </a>
        </section>

        <ScrollMarquee />

        <div id="recit" className="mp-story">
          <article id="deux-idees" className="mp-seq" aria-labelledby="titre-deux-idees" data-score-section="idees">
            <div className="mp-wrap mp-seq-inner">
              <p className="mp-eyebrow" data-reveal>01 · Deux idées</p>
              <h2 id="titre-deux-idees" data-split>Deux idées, imaginées séparément.</h2>
              <div className="mp-prose" data-reveal>
                <p>
                  <FounderRef id="stan">Stan</FounderRef> souhaitait développer son propre assistant personnel autonome,
                  directement sur son ordinateur. Inspiré par JARVIS, il imaginait un agent
                  capable d'interagir avec son PC, de mémoriser des informations et de
                  réaliser différentes tâches.
                </p>
                <p>
                  <FounderRef id="adam">Adam</FounderRef> avait une vision similaire : créer un assistant personnel inspiré de
                  JARVIS, mais matérialisé dans une véritable boîte, pour pouvoir l'utiliser
                  au quotidien.
                </p>
              </div>
              <FounderPair variant="idea" />
              <div className="mp-prose" data-reveal>
                <p>
                  Lorsqu'<FounderRef id="adam">Adam</FounderRef> propose à <FounderRef id="stan">Stan</FounderRef> de réunir leurs idées autour d'un projet commun,
                  à l'occasion d'un concours, une évidence s'impose rapidement : pourquoi ne
                  pas aller plus loin et construire ensemble un véritable écosystème ?
                </p>
              </div>
            </div>
          </article>

          <article
            id="createurs"
            className="mp-seq mp-seq--alt"
            aria-labelledby="titre-createurs"
            data-score-section="createurs"
          >
            <div className="mp-wrap mp-seq-inner">
              <p className="mp-eyebrow" data-reveal>02 · Deux créateurs</p>
              <h2 id="titre-createurs" data-split>Deux idées. Une ambition commune.</h2>
              <div className="mp-prose" data-reveal>
                <p>
                  <FounderRef id="stan">Stan</FounderRef> s'est consacré au développement de son intelligence et à la création
                  du site web. De son côté, <FounderRef id="adam">Adam</FounderRef> a pris en charge la conception et la
                  construction physique de la Miles Box.
                </p>
              </div>
              <FounderPair variant="role" />
            </div>
            <div className="mp-pin-quote" data-pin-quote>
              <div className="mp-pin-quote-inner">
                <p className="mp-eyebrow">MILES</p>
                <p className="mp-pin-quote-text">C'est ainsi qu'est né MILES.</p>
                <p className="mp-pin-quote-sub">Deux idées. Une ambition commune.</p>
              </div>
            </div>
          </article>

          <article id="miles-box" className="mp-seq" aria-labelledby="titre-miles-box" data-score-section="box">
            <div className="mp-wrap mp-seq-inner">
              <p className="mp-eyebrow" data-reveal>03 · La Miles Box</p>
              <h2 id="titre-miles-box">
                <FoldText
                  text="Un assistant qui prend forme."
                  highlight="forme."
                  splitBy="word"
                  foldStyle="paper"
                  hinge="top"
                  trigger="scroll"
                  duration={0.95}
                  stagger={0.065}
                  foldAngle={88}
                  ease="power3.out"
                  perspective={700}
                  creaseShading={0.5}
                  fontSize="clamp(2rem, 4.6vw, 3.8rem)"
                  fontWeight={700}
                  color="var(--mp-ink)"
                />
              </h2>
              <div className="mp-prose" data-reveal>
                <p>
                  Aujourd'hui, MILES possède déjà un prototype fonctionnel, capable de
                  mémoriser des informations et d'interagir avec ses utilisateurs. Son
                  évolution doit notamment lui permettre d'effectuer des actions directement
                  sur un ordinateur.
                </p>
                <p>
                  Mais MILES ne se limite pas à un logiciel : nous développons également la
                  Miles Box, un boîtier imaginé pour accueillir l'assistant. Le boîtier est
                  conçu en 3D et imprimé ; le prototype évolue par mises à jour successives.
                </p>
              </div>

              <h3 className="mp-subhead" data-reveal>Le boîtier, en volume.</h3>
            </div>

            {/* Chapitre film plein écran : la 3D réelle remplace les rendus studio. */}
            <BoxFilm reduceMotion={reduceMotion} />

            <div className="mp-wrap mp-seq-inner">
              <h3 className="mp-subhead" data-reveal>Architecture : un PC et une ESP32.</h3>
              <div className="mp-diagram" data-reveal role="group" aria-label="Architecture de la Miles Box">
                <div className="mp-diagram-node mp-diagram-node--local">
                  <h4>PC</h4>
                  <p>
                    Intelligence, mémoire, traitement et réalisation des tâches.
                    <strong className="mp-data-home">Vos données restent chez vous.</strong>
                  </p>
                </div>
                <div className="mp-diagram-link" aria-hidden="true">
                  <span />
                </div>
                <div className="mp-diagram-node">
                  <h4>ESP32</h4>
                  <p>
                    Communication avec les composants physiques et gestion des interactions
                    matérielles.
                  </p>
                  <p className="mp-esp32-line">
                    L'ESP32 est un microcontrôleur Wi-Fi et Bluetooth à quelques euros : il lit
                    les capteurs, pilote les composants et transmet tout au PC.
                  </p>
                </div>
              </div>

              <p className="mp-sys-inline-link-wrap" data-reveal>
                <Link className="mp-sys-inline-link" to="/systeme">
                  Voir le système MILES sous le capot
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
              </p>

              <h3 className="mp-subhead" data-reveal>Le matériel aujourd'hui.</h3>
              <div className="mp-legend">
                <div className="mp-legend-item" data-reveal>
                  <span className="mp-tag mp-tag--done">Sur le boîtier</span>
                  <p>Boîtier imprimé en 3D, monogramme MILES en relief.</p>
                </div>
                <div className="mp-legend-item" data-reveal>
                  <span className="mp-tag mp-tag--doc">En place</span>
                  <p>Architecture PC + ESP32.</p>
                </div>
                <div className="mp-legend-item" data-reveal>
                  <span className="mp-tag">Évolutions</span>
                  <p>
                    Boutons, LED, microphone, haut-parleur, caméra, capteurs de proximité :
                    des mises à jour et de nouveaux éléments seront ajoutés au fil des versions.
                  </p>
                </div>
              </div>
            </div>
          </article>

          <article
            id="ecosysteme"
            className="mp-seq mp-seq--alt"
            aria-labelledby="titre-ecosysteme"
            data-score-section="ecosysteme"
          >
            <div className="mp-wrap mp-seq-inner">
              <p className="mp-eyebrow" data-reveal>04 · L'écosystème MILES</p>
              <h2 id="titre-ecosysteme" data-split>Trois éléments, un même assistant.</h2>
              <div className="mp-prose" data-reveal>
                <p>
                  Pour compléter cet ensemble, nous construisons Miles Companion : une
                  application destinée à contrôler et personnaliser l'assistant. Notre
                  ambition est de proposer un assistant personnel évolutif, privilégiant le
                  fonctionnement local et laissant à son utilisateur le contrôle de ses
                  données et de ses interactions.
                </p>
              </div>
              <div className="mp-cards mp-cards--3">
                <div className="mp-card" data-reveal>
                  <p className="mp-card-kicker">L'intelligence</p>
                  <h3>MILES</h3>
                  <span className="mp-tag mp-tag--done">Prototype fonctionnel</span>
                  <p>
                    Échanges textuels et mémoire. Les actions sur l'ordinateur sont annoncées
                    pour une prochaine mise à jour.
                  </p>
                </div>
                <div className="mp-card" data-reveal>
                  <p className="mp-card-kicker">Le support physique</p>
                  <h3>Miles Box</h3>
                  <span className="mp-tag mp-tag--wip">Mises à jour à venir</span>
                  <p>
                    Boîtier conçu en 3D et imprimé. Architecture : PC + ESP32.
                  </p>
                </div>
                <div className="mp-card" data-reveal>
                  <p className="mp-card-kicker">Le contrôle et la personnalisation</p>
                  <h3>Miles Companion</h3>
                  <span className="mp-tag mp-tag--wip">En construction</span>
                  <p>Application destinée à contrôler et personnaliser l'assistant.</p>
                </div>
              </div>

              <ElectricBorder
                color="#5aa7ff"
                glowColor="#a78bfa"
                speed={0.8}
                chaos={0.45}
                spread={0.5}
                thickness={1.4}
                strands={2}
                glow={0.65}
                intensity={0.95}
                arcs={0.7}
                flicker={0.35}
                borderRadius={22}
                interactive
                cursorRadius={90}
                theme="dark"
                className="mp-electric-wrap"
              >
                <div className="mp-control-panel" data-reveal>
                  <div>
                    <p className="mp-eyebrow">Cockpit Miles Companion</p>
                    <h3>Piloter la vraie box, bientôt depuis le site.</h3>
                    <p>
                      Le cockpit de contrôle (conversation, mémoire, mises à jour, état du
                      boîtier) fonctionne déjà sur la box via un accès privé Tailscale. Une
                      URL publique sécurisée sera publiée ici prochainement.
                    </p>
                  </div>
                  <ControlBoxButton className="mp-button mp-button--primary" />
                </div>
              </ElectricBorder>

              <h3 className="mp-subhead" data-reveal>Où en est le projet ?</h3>
              <ul className="mp-status">
                {PROJECT_STATUS.map((item) => (
                  <li key={item.label} data-reveal className={`mp-status-row mp-status-row--${item.tone}`}>
                    <span className="mp-status-label">{item.label}</span>
                    <span className="mp-status-text">{item.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </article>

          <article id="ensemble" className="mp-seq" aria-labelledby="titre-ensemble" data-score-section="ensemble">
            <div id="participer" className="mp-participation">
              <div className="mp-wrap mp-seq-inner">
                <p className="mp-eyebrow" data-reveal>05 · Construire la suite ensemble</p>
                <h2 id="titre-ensemble">
                  <FoldText
                    text="Construire la suite, ensemble."
                    highlight="ensemble."
                    splitBy="word"
                    foldStyle="paper"
                    hinge="top"
                    trigger="scroll"
                    duration={1.15}
                    stagger={0.07}
                    foldAngle={88}
                    ease="power3.out"
                    perspective={700}
                    creaseShading={0.5}
                    fontSize="clamp(2rem, 4.6vw, 3.8rem)"
                    fontWeight={700}
                    color="var(--mp-ink)"
                  />
                </h2>
                <div className="mp-prose" data-reveal>
                  <p className="mp-statement">{SUPPORT_COPY.storyIntroStatement}</p>
                  <p>{SUPPORT_COPY.storyIntroLead}</p>
                  <p>{SUPPORT_COPY.storyIntroActions}</p>
                </div>
                <p className="mp-transition-lead" data-reveal>
                  {SUPPORT_COPY.transitionLead}
                </p>
              </div>

              <div className="mp-wrap mp-trio-wrap">
                <ThirdCardReveal />
              </div>

              <div className="mp-wrap mp-seq-inner mp-participation-blocks">
                <div id="soutenir-miles" className="mp-participation-block">
                  <SupportCta variant="home" />
                </div>

                <section
                  id="proposer-idee"
                  className="mp-participation-block"
                  aria-labelledby="titre-proposer-idee"
                >
                  <h3 id="titre-proposer-idee" className="mv-sr">
                    Proposer une idée et découvrir les idées publiées
                  </h3>
                  <IdeaBoard />
                </section>

                <aside className="mp-innov" aria-label="Concours INNOVEZ">
                  <p>
                    <strong>{SUPPORT_COPY.innovTitle}</strong> {SUPPORT_COPY.innovText}
                  </p>
                </aside>

                <div className="mp-contribuer">
                  <h3 className="mp-subhead" data-reveal>
                    {SUPPORT_COPY.contributeTitle}
                  </h3>
                  <div className="mp-cards mp-cards--3">
                    <Link className="mp-card mp-card--link" data-reveal to="/soutenir#contribuer">
                      <p className="mp-card-kicker">Particuliers</p>
                      <p>Soutien financier, matériel, compétences ou idées.</p>
                      <span className="mp-card-link">
                        Voir comment contribuer
                        <ChevronRight size={14} aria-hidden="true" />
                      </span>
                    </Link>
                    <Link className="mp-card mp-card--link" data-reveal to="/partenaires">
                      <p className="mp-card-kicker">Entreprises</p>
                      <p>Partenariats commerciaux, techniques, matériels et financiers.</p>
                      <span className="mp-card-link">
                        Devenir partenaire
                        <ChevronRight size={14} aria-hidden="true" />
                      </span>
                    </Link>
                    <Link className="mp-card mp-card--link" data-reveal to="/soutenir#contact">
                      <p className="mp-card-kicker">Passionnés</p>
                      <p>Tests, conseils, retours et participation au développement.</p>
                      <span className="mp-card-link">
                        Nous écrire
                        <ChevronRight size={14} aria-hidden="true" />
                      </span>
                    </Link>
                  </div>
                  <div className="mp-actions mp-actions--start" data-reveal>
                    <Link className="mp-star-link" to="/carte">
                      <StarBorder
                        as="span"
                        color="#c084fc"
                        trailColor="#00d1ff"
                        backgroundColor="rgba(24,12,44,0.82)"
                        textColor="#f4f2ec"
                        borderColor="rgba(192,132,252,0.3)"
                        radius={999}
                        thickness={1}
                        duration={4.5}
                        trailLength={0.32}
                        stars={2}
                        glow={0.65}
                        hover="lap"
                        sparkle
                        clickPulse
                        theme="dark"
                        className="mp-button mp-button--primary mp-star-support"
                        style={{ height: 48, padding: "0 22px", fontSize: 15, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 8 }}
                      >
                        Obtenir ma carte de soutien
                        <ChevronRight size={16} aria-hidden="true" />
                      </StarBorder>
                    </Link>
                    <Link className="mp-button mp-button--secondary mp-partner-button" to="/soutenir">
                      <Handshake size={16} aria-hidden="true" />
                      Toutes les façons de soutenir
                    </Link>
                    <Link className="mp-button mp-button--secondary mp-partner-button" to="/partenaires">
                      <Handshake size={16} aria-hidden="true" />
                      Devenir partenaire
                    </Link>
                    <ShareButton />
                  </div>
                  <p className="mp-note" data-reveal>
                    Le soutien financier passe par le contact et la collaboration : aucun paiement
                    en ligne.
                  </p>
                </div>
              </div>
            </div>
          </article>
        </div>

        <PublicFooter />
      </main>
      </div>
      {!ready ? (
        <div className="mp-preload" role="status" aria-label="Préparation de votre site">
          <img src="/assets/miles-logo-64.png" alt="" width={36} height={36} />
          <span>Préparation de votre site et de ses animations…</span>
        </div>
      ) : null}
      {ready && gate && !curtainDone ? (
        <CurtainReveal
          onReveal={handleReveal}
          onAlmostOpen={handleAlmostOpen}
          onFinished={handleCurtainFinished}
          onSkip={handleSkip}
        />
      ) : null}
    </>
  );
}
