import { lazy, Suspense, useCallback, useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { MotionValue } from "framer-motion";
import { Link } from "react-router-dom";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { ArrowRight, ChevronDown, Code2, MailQuestion } from "lucide-react";
import { ContactCard } from "../components/ContactCard";
import { LikeCard } from "../components/LikeCard";
import {
  COMPETITION,
  PAGE_DESCRIPTION,
  PAGE_TITLE,
  PUBLIC_REPO,
  ogImageFor,
} from "../content/presentation";
import { applySeo, siteBase } from "../lib/seo";
import "./presentation.css";

const BoxStage = lazy(() =>
  import("../components/BoxStage").then((module) => ({ default: module.BoxStage })),
);

const SPRING = { type: "spring" as const, stiffness: 120, damping: 22, mass: 0.8 };

const HERO_POSTER = {
  src: "/assets/img/box-hero-light-960.webp",
  srcSet:
    "/assets/img/box-hero-light-480.webp 480w, /assets/img/box-hero-light-960.webp 960w, /assets/img/box-hero-light-1600.webp 1600w",
};

function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduceMotion = useReducedMotion() === true;
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.35 }}
      transition={reduceMotion ? { duration: 0 } : { ...SPRING, delay }}
    >
      {children}
    </motion.div>
  );
}

/** Opacité d'un texte de plan : 1 au centre de son plan, 0 pendant les transitions. */
function planFadeOpacity(progress: number, center: number): number {
  const distance = Math.abs(progress - center);
  if (distance <= 0.055) return 1;
  if (distance >= 0.105) return 0;
  return (0.105 - distance) / 0.05;
}

/**
 * Enveloppe le texte d'un plan : il n'apparaît que lorsque le boîtier est dans
 * sa pose, et s'efface pendant que le boîtier passe à la pose suivante.
 * Avec les animations réduites, les plans sont dans le flux normal : opacité 1.
 */
function PlanFade({
  progress,
  index,
  children,
}: {
  progress: MotionValue<number>;
  index: number;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion() === true;
  const center = index / 4;
  const opacity = useTransform(progress, (value) =>
    reduceMotion ? 1 : planFadeOpacity(value, center),
  );
  const pointerEvents = useTransform(opacity, (value) => (value < 0.5 ? "none" : "auto"));
  return (
    <motion.div className="mp-plan-inner" style={{ opacity, pointerEvents }}>
      {children}
    </motion.div>
  );
}

function StageFallback() {
  return (
    <div className="mp-stage-media is-static">
      <img
        className="mp-stage-poster"
        src={HERO_POSTER.src}
        srcSet={HERO_POSTER.srcSet}
        sizes="100vw"
        alt=""
        width={960}
        height={640}
        draggable={false}
      />
    </div>
  );
}

function JoinButton({ small = false }: { small?: boolean }) {
  return (
    <Link
      className={`mp-button mp-button--primary${small ? " mp-button--small" : ""}`}
      to="/connexion"
    >
      Rejoindre votre box
      {small ? null : <ArrowRight size={16} aria-hidden="true" />}
    </Link>
  );
}

function StudioInset({
  srcSet,
  src,
  alt,
  sizes,
}: {
  srcSet: string;
  src: string;
  alt: string;
  sizes: string;
}) {
  return (
    <figure className="mp-inset">
      <img src={src} srcSet={srcSet} sizes={sizes} alt={alt} width={960} height={640} loading="lazy" />
    </figure>
  );
}

export function PresentationPage() {
  const filmRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion() === true;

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
    theme?.setAttribute("content", "#f5f5f7");
    return () => {
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
  }, []);

  const { scrollYProgress } = useScroll({
    target: filmRef,
    offset: ["start start", "end end"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.6 });

  // Faisceau lumineux du fond : il balaie la surface claire au fil du film.
  const BEAM_STOPS = [0, 0.1, 0.2, 0.3, 0.45, 0.55, 0.7, 0.8, 0.95, 1];
  const beamX = useTransform(
    smooth,
    BEAM_STOPS,
    ["-26%", "-22%", "-14%", "-6%", "8%", "10%", "-10%", "-12%", "4%", "4%"],
  );
  const beamRotate = useTransform(smooth, BEAM_STOPS, [-16, -15, -13, -10, 8, 10, 4, 2, -10, -10]);
  const beamOpacity = useTransform(
    smooth,
    BEAM_STOPS,
    [0.9, 1, 0.9, 0.85, 1, 1, 0.6, 0.55, 1, 0.95],
  );

  const scrollToDiscover = useCallback(() => {
    const target = document.getElementById("plan-decouvrir");
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Position exacte du plan : on ignore le décalage d'ancrage (scroll-padding-top)
    // prévu pour les liens qui doivent passer sous la barre du haut.
    const top = target.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
  }, []);

  return (
    <main id="mp-contenu" className="mp">
      <a className="mp-skip" href="#mp-hero">
        Aller au contenu
      </a>

      <header className="mp-top">
        <div className="mp-top-inner">
          <a className="mp-brand" href="#mp-hero" aria-label="Miles Box, retour en haut">
            <img src="/assets/miles-box-mark.svg" alt="" width={26} height={26} />
            <span>Miles Box</span>
          </a>
          <JoinButton small />
        </div>
      </header>

      <section id="film" className="mp-film" ref={filmRef} aria-label="Miles Box, le film de la page">
        <div className="mp-stage">
          <div className="mp-stage-bg" aria-hidden="true">
            {reduceMotion ? null : (
              <motion.div
                className="mp-beam"
                style={{ x: beamX, rotate: beamRotate, opacity: beamOpacity }}
              />
            )}
            <div className="mp-glow" />
          </div>
          <div
            className="mp-stage-holder"
            role="img"
            aria-label="Boîtier Miles Box en 3D : boîtier bleu imprimé en 3D, logo MILES gravé sur le couvercle, qui tourne au fil du défilement."
          >
            {reduceMotion ? (
              <StageFallback />
            ) : (
              <Suspense fallback={<StageFallback />}>
                <BoxStage progress={smooth} />
              </Suspense>
            )}
          </div>
        </div>

        <div className="mp-plans">
          <article id="mp-hero" className="mp-plan mp-plan--hero">
            <PlanFade progress={smooth} index={0}>
              <div className="mp-plan-copy">
                <Reveal>
                  <p className="mp-eyebrow">
                    {COMPETITION.name} · {COMPETITION.organizer}
                  </p>
                  <h1>L’assistant IA qui reste chez vous.</h1>
                  <p className="mp-lead">Mémoire locale. Vous gardez la main.</p>
                  <div className="mp-actions">
                    <JoinButton />
                    <button
                      type="button"
                      className="mp-button mp-button--ghost"
                      onClick={scrollToDiscover}
                    >
                      Découvrir la box
                    </button>
                  </div>
                  <p className="mp-scroll-hint" aria-hidden="true">
                    Faites défiler
                    <ChevronDown size={15} />
                  </p>
                </Reveal>
              </div>
            </PlanFade>
          </article>

          <article id="plan-decouvrir" className="mp-plan">
            <PlanFade progress={smooth} index={1}>
              <div className="mp-plan-copy">
                <Reveal>
                  <p className="mp-eyebrow">01 · Particuliers</p>
                  <h2>Vos données sortent-elles ?</h2>
                  <p className="mp-lead">Non. Elles restent sur la box.</p>
                </Reveal>
              </div>
            </PlanFade>
          </article>

          <article id="plan-maitrise" className="mp-plan mp-plan--right">
            <PlanFade progress={smooth} index={2}>
              <div className="mp-plan-copy">
                <Reveal>
                  <p className="mp-eyebrow">02 · Maîtrise</p>
                  <h2>Qui décide ? Vous.</h2>
                  <p className="mp-lead">
                    Chaque action sensible attend votre accord. 60 secondes, une seule fois.
                  </p>
                  <StudioInset
                    src="/assets/img/box-detail-light-960.webp"
                    srcSet="/assets/img/box-detail-light-480.webp 480w, /assets/img/box-detail-light-960.webp 960w, /assets/img/box-detail-light-1600.webp 1600w"
                    sizes="(max-width: 860px) 62vw, 280px"
                    alt="Le couvercle de Miles Box et son logo MILES."
                  />
                </Reveal>
              </div>
            </PlanFade>
          </article>

          <article id="plan-equipe" className="mp-plan">
            <PlanFade progress={smooth} index={3}>
              <div className="mp-plan-copy">
                <Reveal>
                  <p className="mp-eyebrow">03 · Entreprises</p>
                  <h2>Et pour une équipe ?</h2>
                  <p className="mp-lead">Pilotage centralisé. Journal fiable.</p>
                  <StudioInset
                    src="/assets/img/box-inside-light-960.webp"
                    srcSet="/assets/img/box-inside-light-480.webp 480w, /assets/img/box-inside-light-960.webp 960w, /assets/img/box-inside-light-1600.webp 1600w"
                    sizes="(max-width: 860px) 62vw, 280px"
                    alt="La coque de Miles Box ouverte, posée à côté de son couvercle."
                  />
                </Reveal>
              </div>
            </PlanFade>
          </article>

          <article id="plan-essayer" className="mp-plan mp-plan--final">
            <PlanFade progress={smooth} index={4}>
              <div className="mp-plan-copy">
                <Reveal>
                  <p className="mp-eyebrow">Prototype 01</p>
                  <h2>Prêt à essayer ?</h2>
                  <p className="mp-lead">Le prototype 01 s’essaie sur votre box.</p>
                  <div className="mp-actions">
                    <JoinButton />
                    <button
                      type="button"
                      className="mp-button mp-button--ghost"
                      onClick={scrollToDiscover}
                    >
                      Découvrir la box
                    </button>
                  </div>
                </Reveal>
              </div>
            </PlanFade>
          </article>
        </div>
      </section>

      <section id="avis" className="mp-final" aria-labelledby="mp-avis-title">
        <div className="mp-shell">
          <Reveal className="mp-final-head">
            <p className="mp-eyebrow">Votre avis</p>
            <h2 id="mp-avis-title">Ça vous a plu ?</h2>
            <p className="mp-lead">Un clic, sans compte. Un seul vote par navigateur.</p>
          </Reveal>

          <Reveal delay={0.05}>
            <LikeCard />
          </Reveal>

          <Reveal delay={0.08}>
            <details className="mp-contact-fold" id="contact">
              <summary>
                <MailQuestion size={17} aria-hidden="true" />
                Une question ? Écrivez-nous.
                <ChevronDown size={16} aria-hidden="true" className="mp-fold-chevron" />
              </summary>
              <ContactCard />
            </details>
          </Reveal>
        </div>

        <footer className="mp-footer">
          <div className="mp-shell mp-footer-inner">
            <div className="mp-footer-brand">
              <img src="/assets/miles-box-mark.svg" alt="" width={26} height={26} />
              <div>
                <strong>Miles Box</strong>
                <span>
                  par Milescorp · {COMPETITION.name}, {COMPETITION.organizer}
                </span>
              </div>
            </div>
            <nav className="mp-footer-links" aria-label="Liens de pied de page">
              <Link to="/connexion">Rejoindre votre box</Link>
              <a href={PUBLIC_REPO} target="_blank" rel="noopener noreferrer">
                Code du site
                <Code2 size={12} aria-hidden="true" />
              </a>
              <a href="#mp-hero">Haut de page</a>
            </nav>
            <p className="mp-footer-note">
              Prototype non commercialisé. Aucun service extérieur chargé par cette page.
            </p>
          </div>
        </footer>
      </section>
    </main>
  );
}
