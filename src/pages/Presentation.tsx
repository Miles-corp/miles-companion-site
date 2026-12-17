import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AnimatePresence,
  motion,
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
  Camera,
  Check,
  ChevronDown,
  Cpu,
  ExternalLink,
  Github,
  Layers,
  Mail,
  Menu,
  Play,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BoxScene } from "../components/BoxScene";
import { BrandFilm } from "../components/BrandFilm";
import { ContactCard } from "../components/ContactCard";
import { PrototypeGallery } from "../components/PrototypeGallery";
import { ReviewPulse } from "../components/ReviewPulse";
import { ShareCard } from "../components/ShareCard";
import { SupportCard } from "../components/SupportCard";
import {
  FAQ_ITEMS,
  NAV_ITEMS,
  PAGE_DESCRIPTION,
  PAGE_TITLE,
  PUBLIC_REPO,
  ogImageFor,
} from "../content/presentation";
import { applySeo, siteBase } from "../lib/seo";
import "./presentation.css";

const EASE = [0.16, 1, 0.3, 1] as const;

const PROOF = ["Deux développeurs", "Mémoire locale", "Imprimé en 3D", "Concours Innovez"];

const MARQUEE_ITEMS = [
  "Prototype 01",
  "Film de marque · 14 s",
  "Photos réelles",
  "Imprimé en 3D",
  "Mémoire locale",
  "Vous choisissez l'IA",
  "Concours Innovez · Science & Vie Junior",
];

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Box,
    title: "Il vit sur votre bureau.",
    body: "Miles Box fait tourner MILES, votre assistant personnel. Le logiciel Miles Companion est l'écran de contrôle : vous voyez ce que la machine mesure et ce qu'elle retient.",
  },
  {
    icon: Layers,
    title: "Il se souvient de ce qui compte.",
    body: "Missions, routines, souvenirs : tout est gardé dans une base locale, sur la box. Vos journaux ne partent pas ailleurs.",
  },
  {
    icon: ShieldCheck,
    title: "Il demande avant d'agir.",
    body: "Pour une action sensible, un seul clic ne suffit pas : vous confirmez, et cet accord est à usage unique. Il expire au bout de 60 secondes.",
  },
  {
    icon: Cpu,
    title: "Vous choisissez son IA.",
    body: "La box ne cache aucun modèle. Vous choisissez vous-même le service d'IA utilisé, sur la box ou en ligne, et vous pouvez en changer quand vous voulez.",
  },
];

const FACTS = [
  { value: "60 s", label: "pour confirmer une action sensible, avec un accord à usage unique." },
  { value: "2", label: "administrateurs maximum sur une box ; les autres comptes restent utilisateurs." },
  { value: "0", label: "service extérieur chargé par cette page." },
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
    body: "Miles Box n'est pas en vente aujourd'hui. Vous pouvez suivre le projet, nous écrire ou nous soutenir au Concours Innovez.",
  },
  {
    icon: Cpu,
    title: "L'IA dépend d'un service extérieur.",
    body: "La box ne contient pas de modèle magique. Il faut choisir un service d'IA (sur la box ou en ligne) ; cette page publique n'a accès à aucune clé.",
  },
  {
    icon: ShieldCheck,
    title: "Pas d'accès caché depuis l'extérieur.",
    body: "Par défaut, la box n'accepte de connexions que depuis la machine elle-même. L'ouvrir au réseau local est une décision explicite, jamais un réglage imposé.",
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
      viewport={{ once: true, amount: 0.12 }}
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
            CONCOURS INNOVEZ · SCIENCE &amp; VIE JUNIOR · PROTOTYPE 01 ·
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
        <strong>Miles Box</strong>
        <small>par Milescorp</small>
      </span>
    </span>
  );
}

function FeatureCard({ item, index }: { item: (typeof FEATURES)[number]; index: number }) {
  function onMove(event: ReactPointerEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.currentTarget.style.setProperty("--mx", `${((event.clientX - rect.left) / rect.width) * 100}%`);
    event.currentTarget.style.setProperty("--my", `${((event.clientY - rect.top) / rect.height) * 100}%`);
  }
  return (
    <Reveal delay={index * 0.06}>
      <article className="mp-feature" onPointerMove={onMove}>
        <div className="mp-feature-top">
          <span className="mp-feature-icon" aria-hidden="true">
            <item.icon size={20} />
          </span>
          <span className="mp-mono">0{index + 1}</span>
        </div>
        <h3>{item.title}</h3>
        <p>{item.body}</p>
      </article>
    </Reveal>
  );
}

export function PresentationPage() {
  const reduceMotion = useReducedMotion() ?? false;
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeSection, setActiveSection] = useState("");
  const heroRef = useRef<HTMLElement>(null);

  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 160, damping: 30, mass: 0.25 });

  // Parallaxe douce du héros : le texte et la scène s'éloignent à des vitesses différentes.
  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const copyY = useTransform(heroProgress, [0, 1], [0, 40]);
  const copyOpacity = useTransform(heroProgress, [0, 0.9], [1, 0.25]);
  const stageY = useTransform(heroProgress, [0, 1], [0, 68]);

  const tiltX = useSpring(0, { stiffness: 120, damping: 20, mass: 0.5 });
  const tiltY = useSpring(0, { stiffness: 120, damping: 20, mass: 0.5 });
  const rotateX = useTransform(tiltY, [-0.5, 0.5], [5, -5]);
  const rotateY = useTransform(tiltX, [-0.5, 0.5], [-7, 7]);

  useEffect(() => {
    const base = siteBase();
    applySeo({
      title: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      canonical: `${base}/`,
      image: ogImageFor(base),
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

  // Sommaire vivant : le lien de la section lue s'allume au fil du défilement.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const sections = NAV_ITEMS.map((item) => document.getElementById(item.href.slice(1))).filter(
      (section): section is HTMLElement => section !== null,
    );
    if (sections.length === 0) return undefined;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visible.add(entry.target.id);
            setActiveSection(entry.target.id);
          } else {
            visible.delete(entry.target.id);
          }
        }
        if (visible.size === 0) setActiveSection("");
      },
      { rootMargin: "-35% 0px -55% 0px" },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  function onStageMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (reduceMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    tiltX.set((event.clientX - rect.left) / rect.width - 0.5);
    tiltY.set((event.clientY - rect.top) / rect.height - 0.5);
  }

  function onStageLeave() {
    tiltX.set(0);
    tiltY.set(0);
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
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.href.slice(1);
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={isActive ? "is-active" : undefined}
                  aria-current={isActive ? "location" : undefined}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="mp-nav-actions">
            <a href="#soutenir" className="mp-nav-cta">
              <Trophy size={14} aria-hidden="true" />
              Nous soutenir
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
              <a href="#soutenir" className="mp-mobile-cta" onClick={closeMenu}>
                <Trophy size={15} aria-hidden="true" />
                Nous soutenir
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
          <motion.div
            className="mp-hero-copy"
            style={reduceMotion ? undefined : { y: copyY, opacity: copyOpacity }}
          >
            <motion.p
              className="mp-eyebrow mp-eyebrow--hero"
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE }}
            >
              <span className="mp-signal" aria-hidden="true" />
              Concours Innovez · Science &amp; Vie Junior
            </motion.p>

            <motion.h1
              id="mp-titre"
              className="mp-title"
              initial={reduceMotion ? false : "hidden"}
              animate="show"
              variants={{
                hidden: {},
                show: { transition: { staggerChildren: 0.1, delayChildren: 0.06 } },
              }}
            >
              <span className="mp-title-line">
                <motion.span
                  className="mp-title-inner"
                  variants={{
                    hidden: { y: "112%" },
                    show: { y: "0%", transition: { duration: 0.9, ease: EASE } },
                  }}
                >
                  L'assistant IA
                </motion.span>
              </span>
              <span className="mp-title-line">
                <motion.span
                  className="mp-title-inner"
                  variants={{
                    hidden: { y: "112%" },
                    show: { y: "0%", transition: { duration: 0.9, ease: EASE } },
                  }}
                >
                  qui reste <em>chez vous.</em>
                </motion.span>
              </span>
            </motion.h1>

            <motion.p
              className="mp-lead"
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.3, ease: EASE }}
            >
              Miles Box est un petit boîtier imaginé par deux développeurs. Il fait tourner MILES,
              votre assistant personnel : il garde vos souvenirs en local et vous demande toujours
              votre accord avant d'agir. Voici le vrai prototype, encore en chantier.
            </motion.p>

            <motion.div
              className="mp-hero-cta"
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.42, ease: EASE }}
            >
              <a href="#prototype" className="mp-button mp-button--acid">
                Voir le prototype
                <ArrowDown size={16} aria-hidden="true" />
              </a>
              <a href="#film" className="mp-button mp-button--ghost">
                <Play size={15} aria-hidden="true" />
                Voir le film
              </a>
              <a href="#soutenir" className="mp-button mp-button--ghost">
                <Trophy size={15} aria-hidden="true" />
                Nous soutenir
              </a>
            </motion.div>

            <motion.ul
              className="mp-proof"
              aria-label="Repères"
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.52, ease: EASE }}
            >
              {PROOF.map((item) => (
                <li key={item}>
                  <Check size={13} aria-hidden="true" />
                  {item}
                </li>
              ))}
            </motion.ul>
          </motion.div>

          <motion.div
            className="mp-stage"
            onPointerMove={onStageMove}
            onPointerLeave={onStageLeave}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1, delay: 0.15, ease: EASE }}
            style={reduceMotion ? undefined : { y: stageY }}
          >
            <span className="mp-stage-halo" aria-hidden="true" />
            <BoxScene />

            <motion.figure
              className="mp-hero-photo"
              style={
                reduceMotion
                  ? undefined
                  : { rotateX, rotateY, transformPerspective: 900 }
              }
            >
              <img
                src="/assets/img/real-front-480.webp"
                srcSet="/assets/img/real-front-480.webp 480w, /assets/img/real-front-960.webp 960w"
                sizes="(max-width: 760px) 40vw, 230px"
                width={690}
                height={459}
                alt="Photo réelle du prototype Miles Box : boîtier bleu imprimé en 3D avec le monogramme MILES et son ouverture avant."
                fetchPriority="high"
                decoding="async"
              />
              <figcaption>
                <Camera size={12} aria-hidden="true" />
                Le vrai prototype · photo réelle
              </figcaption>
            </motion.figure>

            <div className="mp-stage-chips" aria-hidden="true">
              <span className="mp-chip">
                <Sparkles size={12} />
                Scène 3D interactive
              </span>
              <span className="mp-chip">
                <Box size={12} />
                Prototype 01
              </span>
            </div>

            <RotatingSeal />
          </motion.div>
        </div>

        <div className="mp-shell mp-hero-foot">
          <span className="mp-mono">Miles Box · Miles Companion · Milescorp</span>
          <span className="mp-hero-foot-note">Photos réelles, rendus studio et film · décembre 2026</span>
          <a href="#prototype" className="mp-scroll">
            Découvrir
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

      <section id="film" className="mp-section mp-film" aria-label="Le film Miles Box">
        <div className="mp-shell">
          <SectionHead
            index="01"
            eyebrow="Le film"
            title={
              <>
                Quatorze secondes, <em>plein écran.</em>
              </>
            }
            lead="Le monogramme MILES s'allume et prend vie dans un décor de lumière. Lancez le film avec le son, ou ouvrez-le en plein écran depuis le lecteur."
          />
          <BrandFilm />
        </div>
      </section>

      <section id="prototype" className="mp-section mp-prototype">
        <div className="mp-shell">
          <SectionHead
            index="02"
            eyebrow="Le prototype"
            title={
              <>
                Le vrai boîtier, <em>sans filtre.</em>
              </>
            }
            lead="Voici le prototype tel qu'il est sorti de l'imprimante 3D : bleu, brut, avec ses défauts. Les rendus studio qui suivent montrent la direction qu'on aimerait lui donner. Un prototype, ça se montre comme ça."
          />
          <PrototypeGallery />
        </div>
      </section>

      <section id="essentiel" className="mp-section mp-essentiel">
        <div className="mp-shell">
          <SectionHead
            index="03"
            eyebrow="L'essentiel"
            title={
              <>
                Un boîtier calme, <em>à votre service.</em>
              </>
            }
            lead="Pas de magie et pas de cloud caché : voici ce que Miles Box fait déjà, et ce qu'il fera encore mieux demain."
          />

          <div className="mp-features">
            {FEATURES.map((item, index) => (
              <FeatureCard key={item.title} item={item} index={index} />
            ))}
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

      <section id="limites" className="mp-section mp-paper mp-limits" aria-labelledby="mp-limites-titre">
        <div className="mp-shell">
          <Reveal>
            <header className="mp-section-head">
              <span className="mp-index" aria-hidden="true">
                04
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

      <section id="faq" className="mp-section mp-paper mp-faq">
        <div className="mp-shell mp-faq-grid">
          <Reveal>
            <div className="mp-faq-intro">
              <span className="mp-index" aria-hidden="true">
                05
              </span>
              <p className="mp-eyebrow">Questions</p>
              <h2>
                Les questions
                <br />
                qu'on nous pose.
              </h2>
              <p className="mp-section-lead">
                Les réponses courtes, sans jargon. Si la vôtre manque, écrivez-nous plus bas.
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
                  Un avis, un partage, <em>un message ?</em>
                </h2>
                <p className="mp-section-lead">
                  Le projet avance à découvert. Dites-nous ce que vous en pensez, faites-le
                  connaître autour de vous, ou écrivez-nous directement.
                </p>
              </div>
            </header>
          </Reveal>

          <Reveal>
            <ReviewPulse />
          </Reveal>

          <Reveal>
            <ShareCard />
          </Reveal>

          <div className="mp-pair">
            <Reveal className="mp-pair-cell">
              <SupportCard />
            </Reveal>
            <Reveal className="mp-pair-cell" delay={0.08}>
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
              imaginé par deux développeurs.
            </p>
            <svg className="mp-wordmark" viewBox="0 0 320 100" aria-hidden="true" focusable="false">
              <text x="0" y="90">
                MILES
              </text>
            </svg>
          </div>
          <div className="mp-footer-bottom">
            <p>
              © 2026 Milescorp · Miles Box est un prototype en cours de conception. Aucun service
              extérieur n'est chargé par cette page.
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
