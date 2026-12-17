import { lazy, Suspense, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Cpu,
  Hand,
  Menu,
  Play,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BrandFilm } from "../components/BrandFilm";
import { ContactCard } from "../components/ContactCard";
import { PrototypeGallery } from "../components/PrototypeGallery";
import { ReviewPulse } from "../components/ReviewPulse";
import { ShareCard } from "../components/ShareCard";
import { SupportCard } from "../components/SupportCard";
import {
  NAV_ITEMS,
  PAGE_DESCRIPTION,
  PAGE_TITLE,
  PUBLIC_REPO,
  ogImageFor,
} from "../content/presentation";
import { applySeo, siteBase } from "../lib/seo";
import "./presentation.css";

const BoxViewer = lazy(() =>
  import("../components/BoxViewer").then((module) => ({ default: module.BoxViewer })),
);

const SPRING = { type: "spring" as const, stiffness: 110, damping: 20, mass: 0.9 };

const ESSENTIAL: { icon: LucideIcon; title: string; body: string; wide: boolean }[] = [
  {
    icon: ShieldCheck,
    title: "Vos données restent ici.",
    body: "Missions, routines et souvenirs sont gardés sur la box. Vos journaux ne partent pas ailleurs.",
    wide: true,
  },
  {
    icon: Hand,
    title: "Vous gardez la main.",
    body: "Chaque action sensible attend votre accord. Il est valable une seule fois et expire au bout de 60 secondes.",
    wide: false,
  },
  {
    icon: Cpu,
    title: "Vous choisissez l'IA.",
    body: "Un service sur la box ou en ligne : vous choisissez, et vous pouvez en changer quand vous voulez.",
    wide: false,
  },
  {
    icon: Wrench,
    title: "Ce qui reste à faire.",
    body: "Le boîtier est un prototype imprimé en 3D, pas encore en vente. La forme et l'électronique vont encore évoluer.",
    wide: true,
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
      initial={reduceMotion ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={reduceMotion ? { duration: 0 } : { ...SPRING, delay }}
    >
      {children}
    </motion.div>
  );
}

function SectionHead({
  eyebrow,
  title,
  lead,
  dark = false,
}: {
  eyebrow: string;
  title: string;
  lead?: string;
  dark?: boolean;
}) {
  return (
    <Reveal>
      <header className={`mp-section-head${dark ? " mp-section-head--dark" : ""}`}>
        <p className="mp-eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        {lead ? <p className="mp-section-lead">{lead}</p> : null}
      </header>
    </Reveal>
  );
}

function HeroFallback() {
  return (
    <div className="mp-viewer">
      <div className="mp-viewer-stage">
        <img
          className="mp-viewer-fallback"
          src="/assets/img/box-hero-light-960.webp"
          alt=""
          width={960}
          height={640}
        />
      </div>
    </div>
  );
}

export function PresentationPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("");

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
    theme?.setAttribute("content", "#ffffff");
    return () => {
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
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

  const closeMenu = () => setMenuOpen(false);

  return (
    <main id="mp-contenu" className="mp">
      <a className="mp-skip" href="#mp-hero">
        Aller au contenu
      </a>

      <header className="mp-nav">
        <div className="mp-nav-inner">
          <a className="mp-brand" href="#mp-hero" aria-label="Miles Box, retour en haut">
            <img src="/assets/miles-box-mark.svg" alt="" width={28} height={28} />
            <span>Miles Box</span>
          </a>

          <nav className="mp-nav-links" aria-label="Sections de la page">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={activeSection === item.href.slice(1) ? "is-active" : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="mp-nav-actions">
            <Link className="mp-nav-link" to="/connexion">
              Rejoindre votre box
            </Link>
            <a className="mp-button mp-button--primary mp-button--small" href="#soutenir">
              Soutenir le projet
            </a>
          </div>

          <button
            type="button"
            className="mp-burger"
            aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
            aria-expanded={menuOpen}
            aria-controls="mp-mobile-nav"
            onClick={() => setMenuOpen((value) => !value)}
          >
            {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>

        <AnimatePresence>
          {menuOpen ? (
            <motion.nav
              id="mp-mobile-nav"
              className="mp-mobile-nav"
              aria-label="Menu mobile"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {NAV_ITEMS.map((item) => (
                <a key={item.href} href={item.href} onClick={closeMenu}>
                  {item.label}
                </a>
              ))}
              <Link to="/connexion" onClick={closeMenu}>
                Rejoindre votre box
              </Link>
              <a className="mp-button mp-button--primary" href="#soutenir" onClick={closeMenu}>
                Soutenir le projet
              </a>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </header>

      <section id="mp-hero" className="mp-hero">
        <div className="mp-shell mp-hero-grid">
          <div className="mp-hero-copy">
            <Reveal>
              <p className="mp-eyebrow">Concours Innovez · Science &amp; Vie Junior</p>
              <h1 id="mp-titre">L'assistant IA qui reste chez vous.</h1>
              <p className="mp-hero-lead">
                Miles Box garde vos missions, vos routines et vos souvenirs en local. Vous
                choisissez son IA, et rien ne se fait sans votre accord.
              </p>
              <div className="mp-hero-actions">
                <a className="mp-button mp-button--primary" href="#soutenir">
                  Soutenir le projet
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
                <Link className="mp-button mp-button--ghost" to="/connexion">
                  Rejoindre votre box
                </Link>
              </div>
              <a className="mp-hero-film-link" href="#film">
                <span className="mp-hero-film-icon" aria-hidden="true">
                  <Play size={11} fill="currentColor" strokeWidth={0} />
                </span>
                Voir le film · 0:14
              </a>
            </Reveal>
          </div>

          <Reveal className="mp-hero-stage" delay={0.08}>
            <Suspense fallback={<HeroFallback />}>
              <BoxViewer />
            </Suspense>
          </Reveal>
        </div>

        <div className="mp-shell">
          <Reveal delay={0.12}>
            <ul className="mp-hero-meta" aria-label="En bref">
              <li>Prototype 01</li>
              <li>Imprimé en 3D</li>
              <li>Mémoire locale</li>
              <li>Deux développeurs</li>
            </ul>
          </Reveal>
        </div>
      </section>

      <section id="film" className="mp-film">
        <div className="mp-shell">
          <SectionHead
            dark
            eyebrow="Le film"
            title="Quatorze secondes."
            lead="Le monogramme MILES s'allume et traverse la lumière. Avec son."
          />
          <Reveal delay={0.08}>
            <BrandFilm />
          </Reveal>
        </div>
      </section>

      <section id="boite" className="mp-section mp-boite">
        <div className="mp-shell">
          <SectionHead
            eyebrow="La boîte"
            title="Sous tous les angles."
            lead="Un boîtier bleu imprimé en 3D, pensé pour tenir sur un bureau sans jamais prendre toute la place."
          />
          <PrototypeGallery />
        </div>
      </section>

      <section id="essentiel" className="mp-section mp-essentiel">
        <div className="mp-shell">
          <SectionHead
            eyebrow="L'essentiel"
            title="Ce qu'elle fait."
            lead="Quatre repères, y compris ce qui reste à faire."
          />
          <div className="mp-bento">
            {ESSENTIAL.map((item, index) => {
              const Icon = item.icon;
              return (
                <Reveal
                  key={item.title}
                  className={`mp-bento-item${item.wide ? " mp-bento-item--wide" : ""}`}
                  delay={index * 0.05}
                >
                  <article className="mp-bento-card">
                    <span className="mp-bento-icon" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <h3>{item.title}</h3>
                    <p>{item.body}</p>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section id="soutenir" className="mp-section mp-soutenir">
        <div className="mp-shell">
          <SectionHead
            eyebrow="Nous soutenir"
            title="Deux gestes suffisent."
            lead="Partagez la page, donnez votre avis, écrivez-nous. Et si vous avez déjà une box, connectez-la."
          />
          <div className="mp-support-stack">
            <Reveal>
              <SupportCard />
            </Reveal>
            <Reveal>
              <div id="avis">
                <ReviewPulse />
              </div>
            </Reveal>
            <Reveal>
              <ShareCard />
            </Reveal>
            <Reveal>
              <ContactCard />
            </Reveal>
          </div>
        </div>
      </section>

      <footer className="mp-footer">
        <div className="mp-shell mp-footer-inner">
          <div className="mp-footer-brand">
            <img src="/assets/miles-box-mark.svg" alt="" width={26} height={26} />
            <div>
              <strong>Miles Box</strong>
              <span>par Milescorp · prototype 01</span>
            </div>
          </div>
          <nav className="mp-footer-links" aria-label="Liens de pied de page">
            <Link to="/connexion">Rejoindre votre box</Link>
            <a href="#soutenir">Nous soutenir</a>
            <a href={PUBLIC_REPO} target="_blank" rel="noopener noreferrer">
              Code du site
              <ArrowUpRight size={12} aria-hidden="true" />
            </a>
            <a href="#mp-hero">Haut de page</a>
          </nav>
          <p className="mp-footer-note">
            Prototype non commercialisé. Aucun service extérieur chargé par cette page.
          </p>
        </div>
      </footer>
    </main>
  );
}
