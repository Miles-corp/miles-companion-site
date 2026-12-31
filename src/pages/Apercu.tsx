import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { Pause, Play, RotateCcw } from "lucide-react";
import { BoxStage } from "../components/BoxStage";
import { FounderCard, FounderLegend, FounderRef } from "../components/FounderCard";
import { BoxCalloutLayer } from "../components/cinematic/BoxCalloutLayer";
import { FilmAtmosphere } from "../components/cinematic/FilmAtmosphere";
import { Soundtrack } from "../components/cinematic/Soundtrack";
import { CurtainReveal } from "../components/opening/CurtainReveal";
import { FOUNDERS } from "../content/founders";
import { STUDIO_RENDERS } from "../content/presentation";
import type { BoxAnchorMap } from "../lib/boxAnchors";
import { applySeo, siteBase } from "../lib/seo";
import {
  SCORE_SECTIONS,
  SCORE_TRACKS,
  formatScoreTime,
} from "../lib/soundtrack";
import "./presentation.css";
import "./cinematic.css";
import LiquidChrome from "../components/fx/LiquidChrome/LiquidChrome";
import ElectricBorder from "../components/fx/ElectricBorder/ElectricBorder";
import StarBorder from "../components/fx/StarBorder/StarBorder";
import GhostComplete from "../components/fx/GhostComplete/GhostComplete";
import GlassSurface from "../components/fx/GlassSurface/GlassSurface";
import PixelCard from "../components/fx/PixelCard/PixelCard";
import DepthText from "../components/fx/DepthText/DepthText";
import FoldText from "../components/fx/FoldText/FoldText";

const ModelViewer = lazy(() => import("../components/fx/ModelViewer/ModelViewer"));
import "./apercu.css";

type PreviewKey = "rideau" | "box" | "createurs" | "musique" | "fx";

const TABS: Array<{ key: PreviewKey; index: string; label: string; hint: string }> = [
  { key: "rideau", index: "A", label: "Ouverture MILES", hint: "Lettres 3D et barre de lumière" },
  { key: "box", index: "B", label: "Box & légendes", hint: "Traits fins façon SVT" },
  { key: "createurs", index: "C", label: "Cartes créateurs", hint: "Stan & Adam" },
  { key: "musique", index: "D", label: "Bande-son", hint: "Piste continue" },
  { key: "fx", index: "E", label: "Effets React Bits", hint: "Chrome, verre, 3D" },
];

function readInitialView(): PreviewKey {
  if (typeof window === "undefined") return "rideau";
  const value = new URLSearchParams(window.location.search).get("vue");
  return TABS.some((tab) => tab.key === value) ? (value as PreviewKey) : "rideau";
}

/* ------------------------------------------------------------------ A */

function RideauPreview() {
  const frameRef = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(true);
  const [finished, setFinished] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [run, setRun] = useState(0);

  const replay = useCallback(() => {
    setRevealed(false);
    setFinished(false);
    setStarted(true);
    setRun((value) => value + 1);
  }, []);

  // Lecture en boucle : l'animation se rejoue automatiquement toutes les
  // ~1,8 s après la fin, pour être vue à coup sûr même sans clic.
  useEffect(() => {
    if (!finished) return undefined;
    const timer = window.setTimeout(replay, 1800);
    return () => window.clearTimeout(timer);
  }, [finished, replay]);

  const reveal = useCallback(() => setRevealed(true), []);
  const finish = useCallback(() => setFinished(true), []);
  const skip = useCallback(() => setRevealed(true), []);
  const playing = started && !finished;

  return (
    <section className="mp-apercu-section" aria-labelledby="apercu-rideau-titre">
      <div className="mp-apercu-section-head">
        <div>
          <p className="mp-eyebrow">Aperçu A · ouverture</p>
          <h2 id="apercu-rideau-titre">Ouverture MILES, lettres 3D et barre de lumière.</h2>
        </div>
        <p>
          M et I arrivent de la gauche, L du haut, E et S de la droite. Le mot se forme, fait un
          tour sur lui-même, puis les autres lettres s'envolent : le L se couche, sa grande barre
          devient horizontale et remplit l'écran. Le site apparaît en miniature et grandit
          jusqu'à prendre toute la page.
        </p>
      </div>
      <div className="mp-apercu-frame" ref={frameRef}>
        <div className="mp-apercu-frame-stage">
          <LiquidChrome
            color="#b9c9ff"
            speed={0.14}
            amplitude={0.22}
            frequencyX={2.5}
            frequencyY={2.5}
            detail={3}
            thickness={1.15}
            roughness={0.2}
            exposure={0.9}
            interactive
            rippleStrength={0.8}
            rippleSize={0.9}
            tilt={0.8}
            intro
            lightMode={false}
            maxDevicePixelRatio={1.5}
            className="mp-apercu-liquid"
          />
          <span className="mp-apercu-frame-veil" aria-hidden="true" />
          <div className={`mp-apercu-mock${revealed ? " is-revealed" : ""}`}>
            <p className="mp-eyebrow">MILES · Assistant personnel</p>
            <h3>Deux idées. Une ambition commune.</h3>
            <p>
              La page d'accueil se dévoile dans la continuité de l'ouverture, avec le boîtier 3D
              et la suite du récit.
            </p>
          </div>
        </div>
        {playing ? (
          <CurtainReveal
            key={run}
            inline
            start={started}
            onReveal={reveal}
            onFinished={finish}
            onSkip={skip}
          />
        ) : null}
        {!started ? (
          <button
            type="button"
            className="mp-button mp-button--secondary mp-apercu-replay"
            onClick={() => setStarted(true)}
          >
            <Play size={16} aria-hidden="true" />
            Lire l'animation
          </button>
        ) : null}
        {finished ? (
          <button type="button" className="mp-button mp-button--secondary mp-apercu-replay" onClick={replay}>
            <RotateCcw size={16} aria-hidden="true" />
            Rejouer l'ouverture
          </button>
        ) : null}
      </div>
      <p className="mp-note">
        Aperçu détaché · film 3D pré-rendu (Blender Cycles, acier brossé bleu nuit) : les lettres
        se rassemblent, le mot tourne, la barre du L ouvre sur le site miniature qui grandit
        (timeline GSAP synchronisée, repli WebGL automatique). L'animation se lance à l'entrée
        dans le cadre ; en mouvement réduit, le mot reste fixe puis s'efface.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ B */

const BOX_STEP_PROGRESS = [0.12, 0.45, 0.78];
const BOX_HOLD_MS = 5200;

function BoxPreview() {
  const progressRef = useRef(BOX_STEP_PROGRESS[0]);
  const anchorsRef = useRef<BoxAnchorMap>({});
  const stepRef = useRef(0);
  const stepChangedAtRef = useRef(0);
  const playingRef = useRef(true);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  playingRef.current = playing;

  const goToStep = useCallback((next: number) => {
    const clamped = ((next % 3) + 3) % 3;
    stepRef.current = clamped;
    setStep(clamped);
    stepChangedAtRef.current = performance.now();
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    stepChangedAtRef.current = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.08, Math.max(0, (now - last) / 1000));
      last = now;
      const target = BOX_STEP_PROGRESS[stepRef.current];
      // Lissage exponentiel : la caméra et le couvercle glissent vers l'étape
      // sans à-coup, même si on change d'étape en cours de transition.
      const follow = 1 - Math.exp(-3.2 * dt);
      progressRef.current += (target - progressRef.current) * follow;
      if (Math.abs(target - progressRef.current) < 0.0004) progressRef.current = target;
      if (playingRef.current && now - stepChangedAtRef.current > BOX_HOLD_MS) {
        goToStep(stepRef.current + 1);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [goToStep]);

  return (
    <section className="mp-apercu-section" aria-labelledby="apercu-box-titre">
      <div className="mp-apercu-section-head">
        <div>
          <p className="mp-eyebrow">Aperçu B · la Miles Box</p>
          <h2 id="apercu-box-titre">La box tourne, les légendes coulissent.</h2>
        </div>
        <p>
          Le boîtier tourne en continu. À chaque étape, la caméra et le couvercle glissent
          vers la nouvelle pose, les traits se tracent et les textes coulissent depuis les
          marges au lieu d'apparaître brutalement.
        </p>
      </div>
      <div className="mp-apercu-boxframe">
        <div className="mp-apercu-boxstage">
          <BoxStage
            variant="film"
            progressRef={progressRef}
            anchorsRef={anchorsRef}
            autoRotate
          />
          <BoxCalloutLayer anchorsRef={anchorsRef} activeStep={step} mode="preview" />
          <GlassSurface
            width="min(440px, 72vw)"
            height={132}
            borderRadius={20}
            borderWidth={0.06}
            brightness={50}
            opacity={0.9}
            blur={10}
            displace={0.35}
            backgroundOpacity={0.06}
            saturation={1.2}
            distortionScale={-120}
            redOffset={0}
            greenOffset={8}
            blueOffset={16}
            renderer="auto"
            refraction
            className="mp-apercu-glass-captions"
            style={{ colorScheme: "dark" }}
          >
            <div className="mp-apercu-boxcaptions" aria-live="polite">
              {STUDIO_RENDERS.map((render, index) => (
                <figure
                  key={render.id}
                  className={`mp-apercu-boxcaption${step === index ? " is-active" : ""}`}
                  aria-hidden={step === index ? undefined : true}
                >
                  <span className="mp-show-index" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")} / 03
                  </span>
                  <strong>{render.title}</strong>
                  <span>{render.caption}</span>
                </figure>
              ))}
            </div>
          </GlassSurface>
        </div>
      </div>
      <div className="mp-apercu-boxbar">
        <button
          type="button"
          className="mp-chip"
          onClick={() => {
            const next = !playing;
            setPlaying(next);
            playingRef.current = next;
            if (next) stepChangedAtRef.current = performance.now();
          }}
        >
          {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          {playing ? "Mettre en pause" : "Lecture auto"}
        </button>
        <div className="mp-apercu-steps" role="group" aria-label="Étapes du film">
          {STUDIO_RENDERS.map((render, index) => (
            <button
              key={render.id}
              type="button"
              className={`mp-apercu-step${step === index ? " is-active" : ""}`}
              onClick={() => goToStep(index)}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              {render.title}
            </button>
          ))}
        </div>
        <span className="mp-apercu-boxhint" aria-live="polite">
          Rotation continue · étape {step + 1}/3
        </span>
      </div>
      <p className="mp-note">
        Aperçu détaché · la rotation ne s'arrête jamais ; les étapes s'enchaînent toutes les
        5,2 s ou au clic, avec glissement de la caméra, du couvercle et des légendes.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ C */

function CreateursPreview() {
  return (
    <section className="mp-apercu-section" aria-labelledby="apercu-createurs-titre">
      <div className="mp-apercu-section-head">
        <div>
          <p className="mp-eyebrow">Aperçu C · cartes créateurs</p>
          <h2 id="apercu-createurs-titre">Deux cartes, une légende.</h2>
        </div>
        <p>
          Chaque créateur a sa carte et son code couleur (bleu pour Stan, violet pour Adam).
          La légende et les repères colorés dans les textes permettent de savoir immédiatement
          à qui correspond chaque explication.
        </p>
      </div>
      <div className="mp-apercu-founders">
        <FounderLegend />
        <div className="mp-founders-grid">
          {FOUNDERS.map((founder, index) => (
            <FounderCard key={founder.id} founder={founder} variant="role" index={index} />
          ))}
        </div>
        <div className="mp-apercu-copy-demo">
          <p>
            Exemple d'explication avec repères :{" "}
            <FounderRef id="stan">Stan</FounderRef> s'est consacré au développement de
            l'intelligence et à la création du site web. De son côté,{" "}
            <FounderRef id="adam">Adam</FounderRef> a pris en charge la conception et la
            construction physique de la Miles Box.
          </p>
        </div>
        <p className="mp-eyebrow">Variante « Deux idées »</p>
        <div className="mp-founders-grid">
          {FOUNDERS.map((founder, index) => (
            <FounderCard key={founder.id} founder={founder} variant="idea" index={index} />
          ))}
        </div>
        <p className="mp-eyebrow">Variante PixelCard</p>
        <div className="mp-apercu-pixel-row">
          {FOUNDERS.map((founder, index) => (
            <PixelCard
              key={`pixel-${founder.id}`}
              colors={
                founder.accent === "blue"
                  ? ["#5aa7ff", "#3882f6", "#a9c8ff", "#c4b5fd"]
                  : ["#a78bfa", "#7c5cff", "#c4b5fd", "#5aa7ff"]
              }
              glowColor={founder.accent === "blue" ? "#5aa7ff" : "#a78bfa"}
              gap={6}
              pixelSize={2.5}
              speed={28}
              shape="square"
              origin="pointer"
              revealDuration={650}
              spotlight={0.6}
              glow={0.55}
              opacity={0.4}
              fade={0.6}
              trigger="hover"
              clickPulse
              intro
              introDelay={index * 120}
              theme="dark"
              radius={22}
              className="mp-apercu-pixel-card"
              style={{ width: "100%", height: 220 }}
            >
              <div className="mp-apercu-pixel-inner">
                <span className="mp-founder-dot" aria-hidden="true" />
                <p className="mp-eyebrow">PixelCard · {founder.name}</p>
                <h3>{founder.name}</h3>
                <p>{founder.role}</p>
              </div>
            </PixelCard>
          ))}
        </div>
      </div>
      <p className="mp-note">
        Aperçu détaché · aucune donnée personnelle ajoutée : seuls les prénoms et rôles déjà
        publics sont repris.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ D */

function MusicPreview() {
  const [section, setSection] = useState("intro");
  const currentIndex = Math.max(
    0,
    SCORE_SECTIONS.findIndex((item) => item.id === section),
  );
  const current = SCORE_SECTIONS[currentIndex] ?? SCORE_SECTIONS[0];
  const currentTrack = SCORE_TRACKS[current.track] ?? SCORE_TRACKS[0];
  const nextInTrack = SCORE_SECTIONS.slice(currentIndex + 1).find(
    (item) => item.track === current.track,
  );
  const nextStart = nextInTrack?.start ?? currentTrack.duration;

  return (
    <section className="mp-apercu-section" aria-labelledby="apercu-musique-titre">
      <div className="mp-apercu-section-head">
        <div>
          <p className="mp-eyebrow">Aperçu D · bande-son</p>
          <h2 id="apercu-musique-titre">Le mix des cinq morceaux libres et originaux, en lecture continue.</h2>
        </div>
        <p>
          Trap Instrumental et Disco Instrumental de Sub_Clair, Retro Funky Groove de
          Bombinsound (Pixabay Content License, usage libre) et deux compositions originales
          Milescorp, « Lueur » et « Nuit douce » : cinq morceaux remasterisés au même niveau
          sonore et enchaînés par un fondu croisé fluide. Trap ouvre le récit, Disco accompagne
          la Miles Box, Lueur couvre l'écosystème, Bombinsound « Construire ensemble » et Nuit
          douce termine sur l'outro.
        </p>
      </div>
      <div className="mp-apercu-music-stage">
        <div className="mp-apercu-music">
        <div className="mp-apercu-music-top">
          <div className="mp-apercu-sound-demo">
            <Soundtrack sectionOverride={section} />
          </div>
          <div>
            <p className="mp-eyebrow">Section à l'écoute</p>
            <h3>{current.label}</h3>
            <p className="mp-note">
              {currentTrack.title} · {formatScoreTime(current.start)} → {formatScoreTime(nextStart)} ·
              transition séquentielle avec court silence
            </p>
          </div>
        </div>
        <div className="mp-apercu-timeline" role="group" aria-label="Repères de la bande-son">
          {SCORE_SECTIONS.map((item) => {
            return (
              <button
                key={item.id}
                type="button"
                className={`mp-apercu-cue${item.id === section ? " is-active" : ""}`}
                style={{ flex: "1 1 0" } as CSSProperties}
                onClick={() => setSection(item.id)}
                title={`${item.label} — ${formatScoreTime(item.start)}`}
                aria-pressed={item.id === section}
              >
                <span className="mp-apercu-cue-bar" aria-hidden="true" />
                <span className="mp-apercu-cue-time">{formatScoreTime(item.start)}</span>
                <span className="mp-apercu-cue-label">{item.label}</span>
              </button>
            );
          })}
        </div>
        <div className="mp-apercu-music-note">
          <p>
            <strong>Son activé par défaut.</strong> Les navigateurs bloquent le son avant une
            interaction : la piste démarre donc en sourdine puis se dévoile au premier clic,
            touche, toucher ou molette. Le bouton Son reste allumé ; un clic dessus coupe ou
            relance la musique.
          </p>
          <p>
            <strong>Mix.</strong> En page réelle, les morceaux s'enchaînent par un fondu croisé fluide
            (transition imperceptible) sur des repères choisis, puis tournent sans boucle
            immédiate. Ici, cliquez une section pour tester le changement de morceau / de
            repère.
          </p>
        </div>
        </div>
      </div>
      <p className="mp-note">
        Aperçu détaché · cinq morceaux libres et originaux remasterisés localement :
        <code>sub_clair-trap-instrumental.mp3</code>,
        <code>sub_clair-disco-instrumental.mp3</code>,
        <code>miles-lueur-original.mp3</code>,
        <code>bombinsound-retro-funky-groove-2.mp3</code> et
        <code>miles-nuit-douce-original.mp3</code> (aucune ressource distante). La musique ne
        démarre qu'après un geste si le navigateur l'exige.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ E */

function FxPreview() {
  return (
    <section className="mp-apercu-section" aria-labelledby="apercu-fx-titre">
      <div className="mp-apercu-section-head">
        <div>
          <p className="mp-eyebrow">Aperçu E · React Bits</p>
          <h2 id="apercu-fx-titre">
            <FoldText
              text="Effets React Bits."
              splitBy="word"
              foldStyle="paper"
              hinge="top"
              trigger="mount"
              duration={0.8}
              stagger={0.06}
              foldAngle={88}
              ease="power3.out"
              perspective={700}
              creaseShading={0.5}
              fontSize="clamp(1.9rem, 3.5vw, 3rem)"
              fontWeight={600}
              color="var(--mp-ink)"
            />
          </h2>
        </div>
        <p>
          Les composants React Bits intégrés au site : bordures électriques, étoile filante,
          texte 3D, verre liquide, complétion fantôme et visionneuse 3D. Les fonds Liquid
          Chrome sont dans les onglets A et D, GlassSurface dans B, PixelCard dans C.
        </p>
      </div>
      <div className="mp-apercu-fx-grid">
        <ElectricBorder
          color="#5aa7ff"
          glowColor="#a78bfa"
          speed={0.8}
          chaos={0.5}
          spread={0.55}
          thickness={1.4}
          strands={2}
          glow={0.55}
          intensity={0.8}
          arcs={0.7}
          flicker={0.4}
          borderRadius={22}
          interactive
          cursorRadius={90}
          theme="dark"
          className="mp-apercu-fx-panel"
        >
          <div className="mp-apercu-fx-inner">
            <p className="mp-eyebrow">ElectricBorder</p>
            <h3>Bordure électrique</h3>
            <p>Arcs bleus et violets autour du panneau, réactifs au pointeur.</p>
          </div>
        </ElectricBorder>
        <GlassSurface
          width="100%"
          height={230}
          borderRadius={22}
          borderWidth={0.06}
          blur={12}
          displace={0.4}
          backgroundOpacity={0.08}
          saturation={1.25}
          distortionScale={-140}
          redOffset={0}
          greenOffset={8}
          blueOffset={16}
          renderer="auto"
          refraction
          className="mp-apercu-fx-glass"
          style={{ colorScheme: "dark" }}
        >
          <div className="mp-apercu-fx-inner mp-apercu-fx-inner--center">
            <p className="mp-eyebrow">GlassSurface</p>
            <h3>Verre liquide</h3>
            <p>Réfraction du fond par filtre SVG, repli givré automatique.</p>
          </div>
        </GlassSurface>
        <div className="mp-apercu-fx-card mp-apercu-fx-stars">
          <p className="mp-eyebrow">StarBorder</p>
          <StarBorder
            as="button"
            type="button"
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
            sparkle
            clickPulse
            theme="dark"
            style={{ height: 46, padding: "0 22px", fontSize: 14, fontWeight: 600 }}
          >
            Bouton étoile
          </StarBorder>
          <StarBorder
            as="button"
            type="button"
            color="#a78bfa"
            trailColor="#5aa7ff"
            backgroundColor="rgba(9,13,26,0.78)"
            textColor="#f4f2ec"
            borderColor="rgba(148,180,255,0.22)"
            radius={999}
            thickness={1}
            duration={7}
            trailLength={0.32}
            stars={2}
            glow={0.5}
            hover="lap"
            clickPulse
            theme="dark"
            style={{ height: 46, padding: "0 22px", fontSize: 14, fontWeight: 600 }}
          >
            Variante violette
          </StarBorder>
        </div>
        <div className="mp-apercu-fx-card mp-apercu-fx-depth">
          <p className="mp-eyebrow">DepthText</p>
          <DepthText
            text="MILES"
            layers={22}
            depth={2}
            faceColor="#f4f2ec"
            depthColor="#5aa7ff"
            gradientDepth
            tilt={7}
            smoothing={0.14}
            perspective={900}
            hoverPush={0.35}
            autoOrbit
            orbitSpeed={0.3}
            fontSize="clamp(2.8rem, 8vw, 5.5rem)"
            fontWeight={800}
            shadow
            intro
          />
        </div>
        <div className="mp-apercu-fx-card mp-apercu-fx-ghost">
          <p className="mp-eyebrow">GhostComplete</p>
          <GhostComplete
            recipient="MILES"
            placeholder="Écrivez votre réponse…"
            background="#0a0f1c"
            editorColor="#040506"
            color="#f4f2ec"
            accent="#a78bfa"
            width={340}
            radius={21}
            delay={240}
            duration={190}
            maxRows={7}
            wordByWord
            suggestions={[
              "Merci pour votre message. Je reviens vers vous rapidement avec une proposition.",
              "C'est noté : je m'en occupe aujourd'hui et je vous tiens informé.",
            ]}
          />
        </div>
        <div className="mp-apercu-fx-card mp-apercu-fx-model">
          <p className="mp-eyebrow">ModelViewer</p>
          <Suspense fallback={<div className="mp-apercu-fx-loading">Chargement de la vue 3D…</div>}>
            <ModelViewer
              url="/assets/models/miles-box.glb"
              width="100%"
              height={360}
              environment="studio"
              exposure={1.05}
              environmentIntensity={1}
              autoRotate
              autoRotateSpeed={0.35}
              autoRotateDelay={2.5}
              dragRotate
              turntable
              zoom={false}
              hoverTilt={0.12}
              float={0.25}
              shadow
              shadowOpacity={0.4}
              intro="rise"
              fit={0.82}
              startAngle={-30}
              tilt={10}
            />
          </Suspense>
        </div>
      </div>
      <p className="mp-note">
        Aperçu détaché · composants React Bits utilisés sous licence MIT + Commons Clause
        (voir THIRD_PARTY_NOTICES.md), adaptés aux couleurs et au mouvement réduit MILES.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ page */

export function ApercuPage() {
  const [view, setView] = useState<PreviewKey>(readInitialView);

  useEffect(() => {
    const base = siteBase();
    applySeo({
      title: "Aperçus détachés — MILES",
      description:
        "Aperçus détachés de la page publique MILES : ouverture texte 3D, légendes du boîtier, cartes créateurs et bande-son continue.",
      canonical: `${base}/apercu`,
    });
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    return () => robots.remove();
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("vue", view);
    window.history.replaceState(null, "", url.toString());
  }, [view]);

  // Effet « Magnet » (inspiré de React Bits) sur les boutons de l'aperçu :
  // léger déplacement vers le pointeur, plafonné, désactivé en mouvement réduit.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return undefined;
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".mp-apercu .mp-button, .mp-apercu .mp-chip, .mp-apercu .mp-apercu-step",
      ),
    );
    const cleanups: Array<() => void> = [];
    for (const node of nodes) {
      const onMove = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return;
        const rect = node.getBoundingClientRect();
        const dx = event.clientX - (rect.left + rect.width / 2);
        const dy = event.clientY - (rect.top + rect.height / 2);
        const x = Math.max(-6, Math.min(6, dx * 0.18));
        const y = Math.max(-5, Math.min(5, dy * 0.22));
        node.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
      };
      const onLeave = () => {
        node.style.translate = "";
      };
      node.addEventListener("pointermove", onMove);
      node.addEventListener("pointerleave", onLeave);
      cleanups.push(() => {
        node.removeEventListener("pointermove", onMove);
        node.removeEventListener("pointerleave", onLeave);
      });
    }
    return () => cleanups.forEach((fn) => fn());
  }, [view]);

  return (
    <>
      <FilmAtmosphere variant="blue" liquid={false} />
      <main className="mp mp-film mp-apercu">
        <header className="mp-apercu-head">
          <div>
            <p className="mp-eyebrow">MILES · aperçus détachés v3.3</p>
            <h1>Aperçus détachés.</h1>
            <p className="mp-lead">
              Cinq aperçus : l'ouverture 3D, les légendes du boîtier, les cartes créateurs,
              la bande-son continue et les effets React Bits intégrés au site.
            </p>
          </div>
          <div className="mp-apercu-head-side">
            <Link className="mp-link" to="/">
              Retour à la présentation
            </Link>
            <a className="mp-link" href="/confidentialite">
              Confidentialité
            </a>
          </div>
        </header>

        <nav className="mp-apercu-tabs" role="tablist" aria-label="Aperçus détachés">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={view === tab.key}
              className={`mp-apercu-tab${view === tab.key ? " is-active" : ""}`}
              onClick={() => setView(tab.key)}
            >
              <span className="mp-apercu-tab-index">{tab.index}</span>
              <span className="mp-apercu-tab-copy">
                <strong>{tab.label}</strong>
                <span>{tab.hint}</span>
              </span>
            </button>
          ))}
        </nav>

        <div className="mp-apercu-panel" role="tabpanel">
          {view === "rideau" ? <RideauPreview /> : null}
          {view === "box" ? <BoxPreview /> : null}
          {view === "createurs" ? <CreateursPreview /> : null}
          {view === "musique" ? <MusicPreview /> : null}
          {view === "fx" ? <FxPreview /> : null}
        </div>
      </main>
    </>
  );
}
