import { useCallback, useEffect, useState } from "react";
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
import { CardTreeBackdrop, CardTreeGrove, CardTreeInfo, useCardTreeData } from "../components/CardTree";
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

const CARD_TITLE = "Votre avis sur MILES - et en plus votre carte de soutien";
const CARD_DESCRIPTION =
  "Donnez votre avis vérifié sur MILES - J'aime ou J'aime pas - et recevez en plus gratuitement votre carte de soutien personnelle numérotée, en PNG. Sans compte, sans mot de passe.";

const SAMPLE_CARD = {
  number: "M-EXEM-PLE0",
  pseudo: "Votre pseudo",
  confirmedAt: Date.parse("2026-12-30T12:00:00.000Z"),
} as const;

/**
 * Page dédiée aux cartes de soutien (/carte) — 3 actes sur une forêt 3D plein écran.
 *
 * L'arbre est un fond photographique animé permanent (photo réelle forêt de pins
 * brumeuse, étalonnage nuit/jour, 0 WebGL, animation CSS 2.5D, cartes en DOM) :
 * 1. Hero — la promesse et l'aperçu de la carte.
 * 2. Arbre + fondements — l'arborescence réelle et les preuves scientifiques.
 * 3. Créer ma carte — le formulaire ; dès que la carte du visiteur existe, la
 *    forêt passe du jour (fondu CSS nuit→jour) sans bloquer la lecture.
 *
 * Aucune fausse rareté, aucun faux chiffre, aucun dark pattern : les compteurs
 * viennent de l'API publique et l'état vide reste honnête.
 */
export function CardPage() {
  const entered = useEntrance(true);
  useScrollReveal();
  useFilmScroll(true);
  useFilmEffects(true);
  const tree = useCardTreeData();
  const [day, setDay] = useState(false);
  const handleCardReady = useCallback(() => setDay(true), []);

  useEffect(() => {
    document.body.classList.add("mp-card-page");
    return () => document.body.classList.remove("mp-card-page");
  }, []);

  useEffect(() => {
    const base = siteBase();
    applySeo({
      title: CARD_TITLE,
      description: CARD_DESCRIPTION,
      canonical: `${base}/carte`,
    });
    const theme = document.querySelector('meta[name="theme-color"]');
    const previous = theme?.getAttribute("content") ?? null;
    theme?.setAttribute("content", day ? "#d9e6ee" : "#040506");
    return () => {
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
  }, [day]);

  return (
    <>
      <FilmAtmosphere variant="violet" liquid={false} />
      <CardTreeBackdrop day={day} />
      <main
        id="mp-contenu"
        className="mp mp--support mp--card mp-film mp--card-immersive"
        data-entered={entered ? "true" : undefined}
        data-day={day ? "true" : "false"}
        style={motionStyle()}
      >
        <a className="mp-skip" href="#mp-hero">
          Aller au contenu
        </a>
        <PublicHeader variant="card" />

        {/* ACTE 1 — HERO */}
        <section id="mp-hero" tabIndex={-1} className="mp-support-hero mp-card-hero mp-card-act mp-card-act--hero" aria-labelledby="carte-titre">
          <div className="mp-wrap mp-card-hero-grid">
            <div className="mp-card-hero-copy mp-card-glass">
              <p className="mp-eyebrow">
                <BadgeCheck size={14} aria-hidden="true" /> Votre avis sur MILES · Stan &amp; Adam
              </p>
              <h1 id="carte-titre" className="mp-split-hero">
                Votre avis sur MILES. <span>Votre carte en plus.</span>
              </h1>
              <p className="mp-lead">
                Dites si MILES vous parle — « J'aime » ou « J'aime pas ». Une fois votre avis
                vérifié, vous recevez gratuitement votre carte de soutien numérotée en PNG.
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
                <a className="mp-button mp-button--secondary" href="#arborescence">
                  Voir l'arbre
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
            <div className="mp-card-preview mp-card-glass">
              <h2 className="mv-sr">Aperçu de la carte de soutien</h2>
              <p className="mp-card-preview-label">En plus : votre carte de soutien (exemple — numéro unique)</p>
              <SupporterCard card={SAMPLE_CARD} variant="compact" showActions={false} />
              <p className="mp-card-preview-note">
                <ShieldCheck size={14} aria-hidden="true" /> La carte n'affiche ni votre avis ni
                votre e-mail.
              </p>
            </div>
          </div>
          <a className="mp-card-scroll-cue" href="#arborescence">
            <span>L'arbre vous attend</span>
            <ArrowDown size={16} aria-hidden="true" />
          </a>
        </section>

        {/* ACTE 2 — ARBRE + FONDEMENTS */}
        <section id="arborescence" className="mp-support-section mp-card-act mp-card-act--tree" aria-labelledby="arborescence-titre">
          <div className="mp-wrap mp-card-tree-layout">
            <header className="mp-card-act-head mp-card-glass">
              <p className="mp-eyebrow">Communauté</p>
              <h2 id="arborescence-titre">Les cartes de soutien.</h2>
              <p className="mp-prose">
                Les cartes de Stan et Adam ouvrent la liste. Chaque avis vérifié ajoute une carte
                réelle et fait vivre la forêt.
              </p>
              <CardTreeInfo data={tree} />
              <p className="mp-card-tree-hint" aria-hidden="true">
                Faites défiler : la caméra traverse la forêt, de la nuit au jour.
              </p>
            </header>

            <div className="mp-card-tree-stage" aria-hidden="true" />
            <CardTreeGrove data={tree} />

            <div id="fondements" className="mp-card-foundations">
              <div className="mp-card-act-head mp-card-glass">
                <p className="mp-eyebrow">Preuves &amp; transparence</p>
                <h2 id="fondements-titre">Pourquoi ce système est différent.</h2>
                <p className="mp-prose">
                  Des mécanismes documentés, un code ouvert, aucune manipulation.
                </p>
              </div>
              <div className="mp-evidence-grid">
                <article className="mp-evidence-card mp-card-glass">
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
                <article className="mp-evidence-card mp-card-glass">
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
                <article className="mp-evidence-card mp-card-glass">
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
              <div className="mp-method mp-card-glass">
                <p>
                  <strong>Original et ouvert.</strong> Pas de faux témoignages, pas de compte à
                  rebours, pas de spam. Le code et la méthode sont publics :{" "}
                  <a href="https://github.com/Miles-corp/miles-companion-site" target="_blank" rel="noopener noreferrer">GitHub</a>
                  {" · "}
                  <a href="https://github.com/Miles-corp/miles-companion-site/blob/main/docs/refonte-soutien/PSYCHOLOGIE-SOUTIEN.md" target="_blank" rel="noopener noreferrer">sources et méthode</a>
                  .
                </p>
                <div className="mp-method-signature">
                  <div className="mp-method-founders" role="group" aria-label="Créateurs de MILES">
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
          </div>
        </section>

        {/* ACTE 3 — CRÉER MA CARTE */}
        <section id="avis" className="mp-support-section mp-card-act mp-card-act--create" aria-label="Créer ma carte">
          <div className="mp-wrap mp-card-create-layout">
            <div className="mp-card-act-head mp-card-glass">
              <p className="mp-eyebrow">Votre avis</p>
              <h2 id="carte-avis">Donnez votre avis.</h2>
              <p className="mp-prose">
                Choisissez « J'aime » ou « J'aime pas ». Confirmez par e-mail : votre avis est
                enregistré et votre carte s'affiche immédiatement, tandis que la forêt passe au
                jour.
              </p>
            </div>
            <div className="mp-support-participation mp-card-glass">
              <SupportPanel onCardReady={handleCardReady} />
            </div>
            <div className="mp-participation-link mp-card-glass mp-card-ideas-link">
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
