import { useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PublicFooter, PublicHeader } from "../components/PublicChrome";
import { CardTree } from "../components/CardTree";
import { SupportPanel } from "../components/SupportPanel";
import { SupporterCard } from "../components/SupporterCard";
import { FOUNDERS } from "../content/founders";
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
                <BadgeCheck size={14} aria-hidden="true" /> Carte de soutien MILES · Stan &amp; Adam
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
                  Créer ma carte
                  <ArrowDown size={16} aria-hidden="true" />
                </a>
                <a className="mp-button mp-button--secondary" href="#arborescence">
                  Voir l'arborescence
                </a>
              </div>
              <p className="mp-card-other-link">
                <Link className="mp-link" to="/soutenir">
                  Autres façons de soutenir
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </p>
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

        <section id="arborescence" className="mp-support-section mp-support-section--alt mp-tree-section" aria-labelledby="arborescence-titre">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Chaque carte compte</p>
            <h2 id="arborescence-titre" data-split>L'arborescence des cartes.</h2>
            <p className="mp-prose" data-reveal>
              Les cartes de Stan et Adam sont les racines. Chaque avis vérifié ajoute une carte
              réelle à l'arbre.
            </p>
            <CardTree />
          </div>
        </section>

        <section id="fondements" className="mp-support-section" aria-labelledby="fondements-titre">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Preuves &amp; transparence</p>
            <h2 id="fondements-titre" data-split>Pourquoi ce système est différent.</h2>
            <p className="mp-prose" data-reveal>
              Des mécanismes documentés, un code ouvert, aucune manipulation.
            </p>
            <div className="mp-evidence-grid">
              <article className="mp-evidence-card" data-reveal>
                <p className="mp-card-kicker">Économie du don</p>
                <h3>Donner fait du bien — pour de vrai</h3>
                <p>
                  L'effet « warm glow » : aider procure une satisfaction en soi, et donner aux
                  autres améliore le bien-être.
                </p>
                <p className="mp-evidence-src">
                  <a href="https://doi.org/10.2307/2234133" target="_blank" rel="noopener noreferrer">Andreoni, 1990 (DOI)</a>
                  {" · "}
                  <a href="https://doi.org/10.1126/science.1150952" target="_blank" rel="noopener noreferrer">Dunn et al., 2008 (DOI)</a>
                </p>
              </article>
              <article className="mp-evidence-card" data-reveal>
                <p className="mp-card-kicker">Psychologie de l'autonomie</p>
                <h3>Un choix libre, sans pression</h3>
                <p>
                  Autonomie, compétence et lien social nourrissent une motivation durable — pas
                  besoin de forcer.
                </p>
                <p className="mp-evidence-src">
                  <a href="https://doi.org/10.1207/S15327965PLI1104_01" target="_blank" rel="noopener noreferrer">Deci &amp; Ryan, 2000 (DOI)</a>
                </p>
              </article>
              <article className="mp-evidence-card" data-reveal>
                <p className="mp-card-kicker">Appropriation &amp; progression</p>
                <h3>Une carte à vous, des étapes claires</h3>
                <p>
                  Un numéro permanent et un pseudo : ce qu'on s'approprie compte davantage ; des
                  étapes simples aident à avancer.
                </p>
                <p className="mp-evidence-src">
                  <a href="https://doi.org/10.1016/j.jcps.2011.08.002" target="_blank" rel="noopener noreferrer">Norton et al., 2012 (DOI)</a>
                  {" · "}
                  <a href="https://doi.org/10.1509/jmkr.43.1.39" target="_blank" rel="noopener noreferrer">Kivetz et al., 2006 (DOI)</a>
                </p>
              </article>
            </div>
            <div className="mp-method" data-reveal>
              <p>
                <strong>Original et ouvert.</strong> Pas de faux témoignages, pas de compte à
                rebours, pas de spam. Le code et la méthode sont publics :{" "}
                <a href="https://github.com/Miles-corp/miles-companion-site" target="_blank" rel="noopener noreferrer">GitHub</a>
                {" · "}
                <a href="https://github.com/Miles-corp/miles-companion-site/blob/main/docs/refonte-soutien/PSYCHOLOGIE-SOUTIEN.md" target="_blank" rel="noopener noreferrer">sources et méthode</a>
                .
              </p>
              <div className="mp-method-signature">
                <div className="mp-method-founders" aria-label="Créateurs de MILES">
                  {FOUNDERS.map((founder) => (
                    <span key={founder.id} className="mp-method-founder">
                      <span
                        className={`mp-method-mono mp-method-mono--${founder.accent}`}
                        aria-hidden="true"
                      >
                        {founder.initial}
                      </span>
                      <span>
                        <strong>{founder.name}</strong>
                        <small>{founder.role}</small>
                      </span>
                    </span>
                  ))}
                </div>
                <p>
                  <strong>Stan &amp; Adam.</strong> Deux créateurs identifiés, pas un compte anonyme —
                  leurs cartes sont les racines de l'arbre.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="avis" className="mp-support-section mp-support-section--alt" aria-labelledby="carte-avis">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Créer ma carte</p>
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

        <PublicFooter />
      </main>
    </>
  );
}

export default CardPage;
