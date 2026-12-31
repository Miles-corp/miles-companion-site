import { useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  HeartHandshake,
  Lightbulb,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PublicFooter, PublicHeader, ShareButton } from "../components/PublicChrome";
import { SupportPanel } from "../components/SupportPanel";
import { SupporterCard } from "../components/SupporterCard";
import { FilmAtmosphere } from "../components/cinematic/FilmAtmosphere";
import { useEntrance, useScrollReveal } from "../lib/motion";
import { useFilmEffects, useFilmScroll } from "../lib/useFilm";
import { motionStyle } from "../lib/motionTokens";
import { applySeo, siteBase } from "../lib/seo";
import "./presentation.css";
import "./cinematic.css";

const CARD_TITLE = "Ma carte de soutien MILES — Votre voix, votre carte";
const CARD_DESCRIPTION =
  "Donnez un avis vérifié sur MILES — J'aime ou J'aime pas — et recevez gratuitement votre carte de soutien personnelle numérotée, en PNG. Sans compte, sans mot de passe.";

const STEPS = [
  {
    n: "1",
    title: "Choisissez votre avis",
    text: "J'aime ou J'aime pas — les deux comptent.",
  },
  {
    n: "2",
    title: "Confirmez par e-mail",
    text: "Un lien à usage unique, valable 30 minutes.",
  },
  {
    n: "3",
    title: "Téléchargez votre carte",
    text: "Numéro permanent, PNG immédiat, pseudo facultatif.",
  },
] as const;

const SAMPLE_CARD = {
  number: "M-EXEM-PLE0",
  pseudo: "Votre pseudo",
  confirmedAt: Date.parse("2026-12-30T12:00:00.000Z"),
} as const;

/**
 * Page dédiée aux cartes de soutien (/carte).
 *
 * Objectif : désencombrer /soutenir (devenu trop dense) et donner un lieu
 * clair, mémorable et désirable pour obtenir sa carte. Les leviers
 * psychologiques sont éthiques et vérifiables : réciprocité (carte offerte),
 * autonomie (choix libre, retrait possible), preuve sociale réelle (compteurs
 * de l'API, aucun faux chiffre), identité (numéro permanent, pseudo), pic de
 * fin positif (confirmation + carte), engagement par petits pas (partager /
 * proposer une idée après, jamais forcé). Aucune fausse rareté ni urgence.
 */
export function CardPage() {
  const entered = useEntrance(true);
  useScrollReveal();
  useFilmScroll(true);
  useFilmEffects(true);

  useEffect(() => {
    const base = siteBase();
    applySeo({
      title: CARD_TITLE,
      description: CARD_DESCRIPTION,
      canonical: `${base}/carte`,
    });
    const theme = document.querySelector('meta[name="theme-color"]');
    const previous = theme?.getAttribute("content") ?? null;
    theme?.setAttribute("content", "#040506");
    return () => {
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
  }, []);

  return (
    <>
      <FilmAtmosphere variant="violet" />
      <main
        id="mp-contenu"
        className="mp mp--support mp--card mp-film"
        data-entered={entered ? "true" : undefined}
        style={motionStyle()}
      >
        <a className="mp-skip" href="#mp-hero">
          Aller au contenu
        </a>
        <PublicHeader variant="card" />

        <section id="mp-hero" className="mp-support-hero mp-card-hero" aria-labelledby="carte-titre">
          <div className="mp-wrap mp-card-hero-grid">
            <div className="mp-card-hero-copy">
              <p className="mp-eyebrow">
                <BadgeCheck size={14} aria-hidden="true" /> Carte de soutien MILES
              </p>
              <h1 id="carte-titre" className="mp-split-hero">
                Votre voix compte. <span>Votre carte reste.</span>
              </h1>
              <p className="mp-lead">
                Un avis vérifié — « J'aime » ou « J'aime pas » — et vous recevez gratuitement
                votre carte numérotée en PNG.
              </p>
              <ul className="mp-card-benefits" aria-label="Ce que comprend votre carte de soutien">
                <li>
                  <CheckCircle2 size={16} aria-hidden="true" /> Gratuite, sans engagement
                </li>
                <li>
                  <ShieldCheck size={16} aria-hidden="true" /> Sans compte ni mot de passe
                </li>
                <li>
                  <Mail size={16} aria-hidden="true" /> E-mail jamais affiché
                </li>
                <li>
                  <Sparkles size={16} aria-hidden="true" /> Numéro permanent · pseudo facultatif
                </li>
              </ul>
              <div className="mp-actions mp-actions--start">
                <a className="mp-button mp-button--primary" href="#avis">
                  Donner mon avis
                  <ArrowDown size={16} aria-hidden="true" />
                </a>
                <Link className="mp-button mp-button--secondary" to="/soutenir">
                  <HeartHandshake size={16} aria-hidden="true" />
                  Autres façons de soutenir
                </Link>
              </div>
              <p className="mp-note">
                Votre avis mesure l'intérêt pour MILES ; ce n'est pas un vote officiel du concours
                INNOVEZ.
              </p>
            </div>
            <div className="mp-card-preview" data-reveal>
              <h2 className="mv-sr">Aperçu de la carte de soutien</h2>
              <p className="mp-card-preview-label">Exemple de carte — votre numéro sera unique</p>
              <SupporterCard card={SAMPLE_CARD} variant="compact" showActions={false} />
              <p className="mp-card-preview-note">
                <ShieldCheck size={14} aria-hidden="true" /> La carte n'affiche ni votre avis ni
                votre e-mail.
              </p>
            </div>
          </div>
        </section>

        <section id="avis" className="mp-support-section mp-support-section--alt" aria-labelledby="carte-avis">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Votre carte</p>
            <h2 id="carte-avis" data-split>Un avis, une carte.</h2>
            <p className="mp-prose" data-reveal>
              Choisissez ci-dessous. Confirmez par e-mail : votre carte s'affiche immédiatement.
            </p>
            <div className="mp-support-participation">
              <SupportPanel />
            </div>
            <div className="mp-participation-link" data-reveal>
              <Link className="mp-link" to="/#participer">
                Proposer une idée ou voir les idées publiées
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section className="mp-support-section" aria-labelledby="carte-etapes">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Comment ça marche</p>
            <h2 id="carte-etapes" data-split>Trois étapes, moins d'une minute.</h2>
            <ol className="mp-card-steps">
              {STEPS.map((step) => (
                <li key={step.n} className="mp-card-step" data-reveal>
                  <span className="mp-card-step-n" aria-hidden="true">{step.n}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mp-support-section mp-support-section--alt" aria-labelledby="carte-apres">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Pour aller plus loin</p>
            <h2 id="carte-apres" data-split>Rien d'obligatoire.</h2>
            <div className="mp-cards mp-cards--3">
              <Link className="mp-card mp-card--link" data-reveal to="/#participer">
                <p className="mp-card-kicker">
                  <Lightbulb size={13} aria-hidden="true" /> Idées
                </p>
                <h3>Proposer une idée</h3>
                <p>Une amélioration, un usage, un retour.</p>
                <span className="mp-card-link">
                  Ouvrir les idées
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </Link>
              <Link className="mp-card mp-card--link" data-reveal to="/soutenir#contribuer">
                <p className="mp-card-kicker">
                  <HeartHandshake size={13} aria-hidden="true" /> Contribuer
                </p>
                <h3>Aider autrement</h3>
                <p>Compétences, matériel ou tests.</p>
                <span className="mp-card-link">
                  Voir comment contribuer
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </Link>
              <div className="mp-card mp-card--share" data-reveal>
                <p className="mp-card-kicker">Partager</p>
                <h3>Faire connaître MILES</h3>
                <p>Partagez le projet autour de vous.</p>
                <ShareButton />
              </div>
            </div>
          </div>
        </section>

        <PublicFooter />
      </main>
    </>
  );
}

export default CardPage;
