import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  ExternalLink,
  Github,
  Layers,
  Mail,
  Menu,
  ShieldCheck,
  Terminal,
  Trophy,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CockpitDemo } from "../components/CockpitDemo";
import { ContactCard } from "../components/ContactCard";
import { LocalCloudSwitch } from "../components/LocalCloudSwitch";
import { PrototypeViewer } from "../components/PrototypeViewer";
import { ReviewPulse } from "../components/ReviewPulse";
import { ShareContest } from "../components/ShareContest";
import {
  FAQ_ITEMS,
  NAV_ITEMS,
  OG_IMAGE,
  PAGE_DESCRIPTION,
  PAGE_TITLE,
  PUBLIC_REPO,
  SITE_URL,
} from "../content/presentation";
import { applySeo } from "../lib/seo";
import "./presentation.css";

const EASE = [0.16, 1, 0.3, 1] as const;

const PROOF = ["Photos retouchées", "Cockpit local", "Prototype 01"];

const MARQUEE_ITEMS = [
  "Prototype 01",
  "Photos retouchées en studio",
  "Mémoire sur la box",
  "Actions confirmées",
  "Sans cloud par défaut",
  "Concours de lancement ouvert",
];

const STEPS: { icon: LucideIcon; title: string; detail: string }[] = [
  {
    icon: Terminal,
    title: "Lire la machine",
    detail:
      "Processeur, mémoire, disque, températures : des mesures réelles, ou la raison de leur absence.",
  },
  {
    icon: Layers,
    title: "Garder la mémoire",
    detail:
      "Missions, routines et souvenirs vivent dans une base locale, sur la box. Les journaux restent chez vous.",
  },
  {
    icon: ShieldCheck,
    title: "Agir avec accord",
    detail:
      "Une action sensible attend votre confirmation. Le jeton est à usage unique et expire en 60 secondes.",
  },
];

const FACTS = [
  { value: "60 s", label: "pour confirmer une action sensible, avec un jeton à usage unique." },
  { value: "2", label: "administrateurs maximum sur une box. Les autres comptes restent utilisateurs." },
  { value: "0", label: "service tiers chargé par cette page de présentation." },
];

const LIMITS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Box,
    title: "Le boîtier n'est pas fini.",
    body: "Le prototype bleu est imprimé en 3D. La forme, les finitions et l'électronique vont encore changer.",
  },
  {
    icon: Trophy,
    title: "Pas de boutique, pas de prix.",
    body: "Miles Box n'est pas en vente aujourd'hui. Vous pouvez suivre le projet, nous écrire ou tenter votre chance au concours.",
  },
  {
    icon: Zap,
    title: "L'IA dépend d'un fournisseur.",
    body: "La box ne contient pas de modèle magique. Il faut configurer un fournisseur local ou distant sur la box ; le site public n'a accès à aucune clé.",
  },
  {
    icon: WifiOff,
    title: "Pas de télémaintenance cachée.",
    body: "L'écoute réseau reste sur 127.0.0.1 par défaut. Ouvrir la box au réseau local est une décision explicite, jamais un réglage imposé.",
  },
];

function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.16 }}
      transition={{ duration: 0.7, ease: EASE, delay: reduceMotion ? 0 : delay }}
    >
      {children}
    </motion.div>
  );
}

function SectionHead({
  index,
  eyebrow,
  title,
  lead,
}: {
  index: string;
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
}) {
  return (
    <Reveal>
      <header className="mp-section-head">
        <span className="mp-index" aria-hidden="true">
          {index}
        </span>
        <div>
          <p className="mp-eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
          {lead ? <p className="mp-section-lead">{lead}</p> : null}
        </div>
      </header>
    </Reveal>
  );
}

function RotatingSeal() {
  return (
    <div className="mp-seal" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <defs>
          <path d="M60,60 m-43,0 a43,43 0 1,1 86,0 a43,43 0 1,1 -86,0" id="mp-seal-path" />
        </defs>
        <circle cx="60" cy="60" r="58" className="mp-seal-ring" />
        <text>
          <textPath href="#mp-seal-path" startOffset="0">
            VISUEL RETOUCHÉ · PROTOTYPE 01 · RETOUCHE STUDIO ·
          </textPath>
        </text>
      </svg>
      <img src="/assets/miles-box-mark.svg" alt="" width={30} height={30} />
    </div>
  );
}

function Brand() {
  return (
    <span className="mp-brand">
      <img src="/assets/miles-box-mark.svg" alt="" width={36} height={36} />
      <span>
        <strong>Miles Companion</strong>
        <small>par Milescorp</small>
      </span>
    </span>
  );
}

export function PresentationPage() {
  const reduceMotion = useReducedMotion() ?? false;
  const [menuOpen, setMenuOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const heroRef = useRef<HTMLElement>(null);

  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 160, damping: 30, mass: 0.25 });

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const photoY = useTransform(heroScroll, [0, 1], [0, 70]);
  const photoScale = useTransform(heroScroll, [0, 1], [1, 0.94]);

  const tiltX = useSpring(0, { stiffness: 130, damping: 18, mass: 0.4 });
  const tiltY = useSpring(0, { stiffness: 130, damping: 18, mass: 0.4 });
  const rotateX = useTransform(tiltY, [-0.5, 0.5], [6, -6]);
  const rotateY = useTransform(tiltX, [-0.5, 0.5], [-8, 8]);
  const tiltShift = useTransform(tiltX, [-0.5, 0.5], [10, -10]);
  const glowX = useMotionValue(50);
  const glowY = useMotionValue(50);

  useEffect(() => {
    applySeo({
      title: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      canonical: `${SITE_URL}/`,
      image: OG_IMAGE,
    });
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  function onStageMove(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    glowX.set(px * 100);
    glowY.set(py * 100);
    if (reduceMotion) return;
    tiltX.set(px - 0.5);
    tiltY.set(py - 0.5);
  }

  function onStageLeave() {
    tiltX.set(0);
    tiltY.set(0);
    glowX.set(50);
    glowY.set(50);
  }

  const closeMenu = () => setMenuOpen(false);

  return (
    <main id="mp-contenu" className="mp">
      <a className="mp-skip" href="#mp-hero">
        Aller au contenu
      </a>

      <motion.div className="mp-progress" style={{ scaleX: progress }} aria-hidden="true" />

      <header className="mp-nav">
        <div className="mp-shell mp-nav-inner">
          <Link to="/" className="mp-brand-link" onClick={closeMenu}>
            <Brand />
          </Link>

          <nav className="mp-nav-links" aria-label="Sommaire">
            {NAV_ITEMS.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>

          <div className="mp-nav-actions">
            <a href="#concours" className="mp-nav-cta">
              <Trophy size={14} aria-hidden="true" />
              Tenter ma chance
            </a>
            <button
              type="button"
              className="mp-burger"
              aria-expanded={menuOpen}
              aria-controls="mp-mobile-nav"
              aria-label={menuOpen ? "Fermer le sommaire" : "Ouvrir le sommaire"}
              onClick={() => setMenuOpen((value) => !value)}
            >
              {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {menuOpen ? (
            <motion.nav
              id="mp-mobile-nav"
              className="mp-mobile-nav"
              aria-label="Sommaire mobile"
              initial={reduceMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: 0.28, ease: EASE }}
            >
              {NAV_ITEMS.map((item) => (
                <a key={item.href} href={item.href} onClick={closeMenu}>
                  {item.label}
                  <ArrowRight size={15} aria-hidden="true" />
                </a>
              ))}
              <a href="#concours" className="mp-mobile-cta" onClick={closeMenu}>
                <Trophy size={15} aria-hidden="true" />
                Tenter ma chance
                <ArrowUpRight size={15} aria-hidden="true" />
              </a>
              <Link to="/connexion" className="mp-mobile-secondary" onClick={closeMenu}>
                Rejoindre votre box
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </header>

      <section id="mp-hero" ref={heroRef} className="mp-hero" aria-labelledby="mp-titre">
        <div className="mp-hero-bg" aria-hidden="true">
          <span className="mp-orb mp-orb--blue" />
          <span className="mp-orb mp-orb--acid" />
          <div className="mp-grid" />
          <div className="mp-grain" />
        </div>

        <div className="mp-shell mp-hero-grid">
          <div className="mp-hero-copy">
            <motion.p
              className="mp-eyebrow mp-eyebrow--hero"
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE }}
            >
              <span className="mp-signal" aria-hidden="true" />
              Miles Box · prototype 01 — décembre 2026
            </motion.p>

            <motion.h1
              id="mp-titre"
              className="mp-title"
              initial={reduceMotion ? false : "hidden"}
              animate="show"
              variants={{
                hidden: {},
                show: { transition: { staggerChildren: 0.11, delayChildren: 0.08 } },
              }}
            >
              <span className="mp-title-line">
                <motion.span
                  className="mp-title-inner"
                  variants={{
                    hidden: { y: "110%" },
                    show: { y: "0%", transition: { duration: 0.9, ease: EASE } },
                  }}
                >
                  L'IA qui reste
                </motion.span>
              </span>
              <span className="mp-title-line">
                <motion.span
                  className="mp-title-inner"
                  variants={{
                    hidden: { y: "110%" },
                    show: { y: "0%", transition: { duration: 0.9, ease: EASE } },
                  }}
                >
                  sur votre <em>bureau.</em>
                </motion.span>
              </span>
            </motion.h1>

            <motion.p
              className="mp-lead"
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.34, ease: EASE }}
            >
              Miles Box, c'est un boîtier compact pour faire tourner MILES, votre assistant
              personnel, et le piloter depuis Miles Companion. Capteurs réels, mémoire locale,
              actions confirmées. Et cette fois, vous voyez le vrai prototype : bleu, imprimé en
              3D, encore perfectible.
            </motion.p>

            <motion.div
              className="mp-actions"
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.46, ease: EASE }}
            >
              <a href="#prototype" className="mp-button mp-button--primary">
                Découvrir le prototype
                <ArrowDown size={16} aria-hidden="true" />
              </a>
              <a href="#concours" className="mp-button mp-button--ghost">
                <Trophy size={15} aria-hidden="true" />
                Participer au concours
                <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </motion.div>

            <motion.ul
              className="mp-proof"
              aria-label="Repères"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.6 }}
            >
              {PROOF.map((item) => (
                <li key={item}>
                  <Check size={13} aria-hidden="true" />
                  {item}
                </li>
              ))}
            </motion.ul>
          </div>

          <motion.div
            className="mp-stage"
            onPointerMove={onStageMove}
            onPointerLeave={onStageLeave}
            style={
              reduceMotion
                ? undefined
                : {
                    y: photoY,
                    scale: photoScale,
                    rotateX,
                    rotateY,
                    transformPerspective: 1100,
                    x: tiltShift,
                  }
            }
          >
            <span className="mp-stage-back" aria-hidden="true" />
            <figure className="mp-photo-frame">
              <div className="mp-photo-window">
                <img
                  src="/assets/img/box-hero-studio-960.webp"
                  srcSet="/assets/img/box-hero-studio-480.webp 480w, /assets/img/box-hero-studio-960.webp 960w"
                  sizes="(max-width: 960px) 92vw, 620px"
                  width={960}
                  height={575}
                  fetchPriority="high"
                  decoding="async"
                  alt="Visuel retouché du prototype Miles Box : boîtier bleu imprimé en 3D, monogramme MILES en relief sur le capot et grande ouverture sur la face avant, sur fond sombre."
                />
                <span className="mp-photo-glare" aria-hidden="true" />
              </div>
              <figcaption>
                <span>Le prototype, retouché en studio.</span>
                <span className="mp-mono">Visuel retouché · décembre 2026</span>
              </figcaption>
            </figure>

            <span className="mp-photo-chip mp-photo-chip--top">
              <Layers size={13} aria-hidden="true" />
              Imprimé en 3D
            </span>
            <span className="mp-photo-chip mp-photo-chip--bottom">
              <Check size={13} aria-hidden="true" />
              Retouche studio
            </span>
            <RotatingSeal />
          </motion.div>
        </div>

        <div className="mp-shell mp-hero-foot">
          <span className="mp-mono">MILES COMPANION / SITE DE PRÉSENTATION</span>
          <span className="mp-hero-foot-note">Photos retouchées en studio · texte sans blabla</span>
          <a href="#prototype" className="mp-scroll">
            Voir le boîtier
            <ArrowDown size={15} aria-hidden="true" />
          </a>
        </div>
      </section>

      <div className="mp-marquee" aria-hidden="true">
        <div className="mp-marquee-track">
          {[0, 1].map((copy) => (
            <div className="mp-marquee-group" key={copy}>
              {MARQUEE_ITEMS.map((item) => (
                <span key={`${copy}-${item}`}>
                  {item}
                  <i />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <section id="prototype" className="mp-section mp-paper">
        <div className="mp-shell">
          <SectionHead
            index="01"
            eyebrow="Le prototype"
            title={
              <>
                Des photos, <em>retouchées en studio.</em>
              </>
            }
            lead="Miles Box n'est pas encore un produit fini. C'est un boîtier bleu sorti d'une imprimante 3D, avec des finitions encore à l'essai. Voici le prototype, présenté dans des visuels retouchés en studio."
          />
          <Reveal>
            <PrototypeViewer />
          </Reveal>
        </div>
      </section>

      <section id="cockpit" className="mp-section mp-dark">
        <div className="mp-shell">
          <SectionHead
            index="02"
            eyebrow="Le cockpit"
            title={
              <>
                Trois gestes. <em>Pas de magie.</em>
              </>
            }
            lead="Miles Companion est l'interface qui pilote la box. Elle montre ce que la machine mesure, garde ce que vous lui confiez et demande votre accord avant d'agir."
          />

          <div className="mp-cockpit-grid">
            <Reveal className="mp-steps">
              <div role="group" aria-label="Choisir une étape du cockpit">
                {STEPS.map((item, index) => (
                  <button
                    key={item.title}
                    type="button"
                    className={`mp-step ${step === index ? "is-active" : ""}`}
                    onClick={() => setStep(index)}
                    aria-pressed={step === index}
                  >
                    <span className="mp-step-num" aria-hidden="true">
                      0{index + 1}
                    </span>
                    <span className="mp-step-icon" aria-hidden="true">
                      <item.icon size={18} />
                    </span>
                    <span className="mp-step-body">
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </span>
                    <ArrowRight size={16} className="mp-step-arrow" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </Reveal>

            <Reveal delay={0.1}>
              <CockpitDemo step={step} />
            </Reveal>
          </div>

          <Reveal>
            <dl className="mp-facts">
              {FACTS.map((fact) => (
                <div className="mp-fact" key={fact.value}>
                  <dt>{fact.value}</dt>
                  <dd>{fact.label}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
      </section>

      <section id="local" className="mp-section mp-paper mp-local">
        <div className="mp-shell">
          <SectionHead
            index="03"
            eyebrow="Local d'abord"
            title={
              <>
                Le cockpit reste <em>chez vous.</em>
              </>
            }
            lead="Miles Companion tourne sur la box et écoute en local par défaut. Pour le modèle IA, vous décidez : un fournisseur local, ou un service distant configuré explicitement sur la box. Aucun choix n'est fait dans votre dos."
          />
          <Reveal>
            <LocalCloudSwitch />
          </Reveal>
        </div>
      </section>

      <section id="faq" className="mp-section mp-faq">
        <div className="mp-shell mp-faq-grid">
          <Reveal>
            <div className="mp-faq-intro">
              <span className="mp-index" aria-hidden="true">
                04
              </span>
              <p className="mp-eyebrow">Questions</p>
              <h2>
                Les questions
                <br />
                qu'on nous pose.
              </h2>
              <p className="mp-section-lead">
                Les réponses courtes, sans jargon. Si la vôtre manque, écrivez-nous en bas de
                page.
              </p>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="mp-faq-list">
              {FAQ_ITEMS.map((item, index) => {
                const isOpen = openFaq === index;
                return (
                  <div className={`mp-faq-item ${isOpen ? "is-open" : ""}`} key={item.q}>
                    <h3>
                      <button
                        type="button"
                        className="mp-faq-q"
                        id={`mp-faq-q-${index}`}
                        aria-expanded={isOpen}
                        aria-controls={`mp-faq-a-${index}`}
                        onClick={() => setOpenFaq(isOpen ? null : index)}
                      >
                        <span>{item.q}</span>
                        <ChevronDown size={18} className="mp-faq-chevron" aria-hidden="true" />
                      </button>
                    </h3>
                    <motion.div
                      id={`mp-faq-a-${index}`}
                      className="mp-faq-a"
                      role="region"
                      aria-labelledby={`mp-faq-q-${index}`}
                      aria-hidden={!isOpen}
                      initial={false}
                      animate={{ height: isOpen ? "auto" : 0, opacity: isOpen ? 1 : 0 }}
                      transition={{ duration: reduceMotion ? 0 : 0.32, ease: EASE }}
                    >
                      <p>{item.a}</p>
                    </motion.div>
                  </div>
                );
              })}
            </div>
          </Reveal>
        </div>
      </section>

      <section id="limites" className="mp-section mp-limits" aria-labelledby="mp-limites-titre">
        <div className="mp-shell">
          <Reveal>
            <header className="mp-section-head">
              <span className="mp-index" aria-hidden="true">
                05
              </span>
              <div>
                <p className="mp-eyebrow">Ce qu'on ne promet pas</p>
                <h2 id="mp-limites-titre">
                  Les limites, <em>sans détour.</em>
                </h2>
                <p className="mp-section-lead">
                  Un projet honnête dit aussi ce qu'il ne sait pas encore faire. Voici ce qui
                  reste ouvert.
                </p>
              </div>
            </header>
          </Reveal>

          <div className="mp-limits-grid">
            {LIMITS.map((item, index) => (
              <Reveal className="mp-limit-card" key={item.title} delay={index * 0.05}>
                <span className="mp-limit-top">
                  <span className="mp-limit-icon" aria-hidden="true">
                    <item.icon size={18} />
                  </span>
                  <span className="mp-mono">0{index + 1}</span>
                </span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="avis" className="mp-section mp-endcap" aria-labelledby="mp-endcap-titre">
        <div className="mp-shell">
          <Reveal>
            <header className="mp-section-head">
              <span className="mp-index" aria-hidden="true">
                06
              </span>
              <div>
                <p className="mp-eyebrow mp-eyebrow--acid">À vous</p>
                <h2 id="mp-endcap-titre">
                  Un avis, un lien, <em>un message ?</em>
                </h2>
                <p className="mp-section-lead">
                  Le projet avance à découvert. Dites-nous ce que vous en pensez, partagez-le
                  autour de vous ou écrivez-nous directement.
                </p>
              </div>
            </header>
          </Reveal>

          <Reveal>
            <ReviewPulse />
          </Reveal>

          <div className="mp-endcap-grid">
            <Reveal className="mp-endcap-col">
              <ShareContest />
            </Reveal>
            <Reveal className="mp-endcap-col" delay={0.08}>
              <ContactCard />
            </Reveal>
          </div>
        </div>
      </section>

      <footer className="mp-footer">
        <div className="mp-shell">
          <div className="mp-footer-top">
            <Link to="/" className="mp-brand-link">
              <Brand />
            </Link>
            <p className="mp-footer-line">
              Un prototype d'assistant IA local,
              <br />
              présenté en studio.
            </p>
            <svg className="mp-wordmark" viewBox="0 0 320 100" aria-hidden="true" focusable="false">
              <text x="0" y="90">
                MILES
              </text>
            </svg>
          </div>
          <div className="mp-footer-bottom">
            <p>
              © 2026 Milescorp · Miles Box est un prototype en cours de conception. Site sans
              ressource tierce chargée par la page.
            </p>
            <nav aria-label="Pied de page">
              <Link to="/connexion">
                <Mail size={13} aria-hidden="true" />
                Rejoindre votre box
              </Link>
              <a href={PUBLIC_REPO} target="_blank" rel="noopener noreferrer">
                <Github size={13} aria-hidden="true" />
                Code du site
                <ExternalLink size={11} aria-hidden="true" />
              </a>
              <a href="#mp-hero">
                <ArrowUp size={13} aria-hidden="true" />
                Haut de page
              </a>
            </nav>
          </div>
        </div>
      </footer>
    </main>
  );
}
