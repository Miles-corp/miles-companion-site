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
    title: "Exprimez votre avis",
    text: "Choisissez « J'aime » ou « J'aime pas ». Les deux avis sont utiles, affichés séparément et comptés une seule fois par adresse e-mail vérifiée.",
  },
  {
    n: "2",
    title: "Confirmez votre e-mail",
    text: "Un lien à usage unique valable 30 minutes vous est envoyé. Aucun compte, aucun mot de passe : votre adresse sert uniquement à vérifier votre avis et à retrouver votre carte.",
  },
  {
    n: "3",
    title: "Recevez votre carte",
    text: "Votre carte personnelle numérotée s'affiche immédiatement. Téléchargez-la en PNG, ajoutez un pseudo facultatif et retrouvez-la plus tard sur un autre appareil.",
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
                Un avis vérifié sur MILES — positif ou négatif — et vous recevez gratuitement
                votre carte personnelle numérotée. Elle garde la trace de votre soutien : à
                télécharger en PNG, à retrouver sur n'importe quel appareil.
              </p>
              <ul className="mp-card-benefits" aria-label="Ce que comprend votre carte de soutien">
                <li>
                  <CheckCircle2 size={16} aria-hidden="true" /> Gratuite et sans engagement
                </li>
                <li>
                  <ShieldCheck size={16} aria-hidden="true" /> Sans compte ni mot de passe
                </li>
                <li>
                  <Mail size={16} aria-hidden="true" /> E-mail jamais affiché publiquement
                </li>
                <li>
                  <Sparkles size={16} aria-hidden="true" /> Numéro permanent et pseudo facultatif
                </li>
              </ul>
              <div className="mp-actions mp-actions--start">
                <a className="mp-button mp-button--primary" href="#avis">
                  Donner mon avis vérifié
                  <ArrowDown size={16} aria-hidden="true" />
                </a>
                <Link className="mp-button mp-button--secondary" to="/soutenir">
                  <HeartHandshake size={16} aria-hidden="true" />
                  Autres façons de soutenir
                </Link>
              </div>
              <p className="mp-note">
                Votre avis mesure l'intérêt pour MILES et nous aide à prioriser la suite. Ce
                n'est pas un vote officiel du concours INNOVEZ.
              </p>
            </div>
            <div className="mp-card-preview" data-reveal>
              <h2 className="mv-sr">Aperçu de la carte de soutien</h2>
              <p className="mp-card-preview-label">
                Aperçu — exemple de carte, votre numéro sera unique et permanent
              </p>
              <SupporterCard card={SAMPLE_CARD} variant="compact" showActions={false} />
              <p className="mp-card-preview-note">
                <ShieldCheck size={14} aria-hidden="true" /> La carte n'affiche jamais votre choix
                d'avis ni votre adresse e-mail.
              </p>
            </div>
          </div>
        </section>

        <section className="mp-support-section" aria-labelledby="carte-pourquoi">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Pourquoi votre avis compte</p>
            <h2 id="carte-pourquoi" data-split>Un petit geste, une trace qui reste.</h2>
            <div className="mp-cards mp-cards--3">
              <article className="mp-card" data-reveal>
                <p className="mp-card-kicker">Utile</p>
                <h3>Il guide la suite du projet</h3>
                <p>
                  Chaque avis vérifié est compté une seule fois, séparément pour « J'aime » et
                  « J'aime pas ». Les deux nous disent ce qui compte pour vous et ce qu'il faut
                  améliorer.
                </p>
              </article>
              <article className="mp-card" data-reveal>
                <p className="mp-card-kicker">Personnel</p>
                <h3>Votre carte vous appartient</h3>
                <p>
                  Un numéro permanent, votre pseudo si vous le souhaitez, un téléchargement PNG
                  immédiat. Vous pouvez la garder, la partager ou simplement l'avoir comme
                  souvenir de votre soutien.
                </p>
              </article>
              <article className="mp-card" data-reveal>
                <p className="mp-card-kicker">Loyal</p>
                <h3>Vous gardez la main</h3>
                <p>
                  Aucun compte, aucun mot de passe, aucune donnée revendue. Vous pouvez modifier
                  votre avis, changer de pseudo ou retirer votre avis à tout moment, sans
                  justification.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section id="avis" className="mp-support-section mp-support-section--alt" aria-labelledby="carte-avis">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Votre carte de soutien</p>
            <h2 id="carte-avis" data-split>Exprimez votre avis, recevez votre carte.</h2>
            <p className="mp-prose" data-reveal>
              Choisissez « J'aime » ou « J'aime pas » : un e-mail de confirmation vous est envoyé
              avec un lien à usage unique. Dès que vous cliquez, votre carte s'affiche ici, avec
              votre numéro définitif.
            </p>
            <div className="mp-support-participation">
              <SupportPanel />
            </div>
            <div className="mp-participation-link" data-reveal>
              <Link className="mp-link" to="/#participer">
                Voir les idées publiées et en proposer une
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section className="mp-support-section" aria-labelledby="carte-etapes">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Simple et transparent</p>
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
            <p className="mp-note" data-reveal>
              Le lien de confirmation est valable 30 minutes et à usage unique ; vous pouvez en
              redemander un depuis le panneau ci-dessus. Service d'envoi des liens : Brevo.
            </p>
          </div>
        </section>

        <section className="mp-support-section mp-support-section--alt" aria-labelledby="carte-apres">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Après votre carte</p>
            <h2 id="carte-apres" data-split>Envie d'aller un peu plus loin ?</h2>
            <p className="mp-prose" data-reveal>
              Rien n'est obligatoire : votre carte est déjà un vrai soutien. Si le cœur vous en
              dit, trois gestes simples prolongent ce soutien, sans engagement ni contrepartie
              promise.
            </p>
            <div className="mp-cards mp-cards--3">
              <Link className="mp-card mp-card--link" data-reveal to="/#participer">
                <p className="mp-card-kicker">
                  <Lightbulb size={13} aria-hidden="true" /> Idées
                </p>
                <h3>Proposer une idée</h3>
                <p>Décrivez un usage, une amélioration ou un retour. Chaque idée est relue avant publication.</p>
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
                <p>Compétences, matériel, tests ou contact : chaque coup de main compte.</p>
                <span className="mp-card-link">
                  Voir comment contribuer
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </Link>
              <div className="mp-card mp-card--share" data-reveal>
                <p className="mp-card-kicker">Partager</p>
                <h3>Faire connaître MILES</h3>
                <p>
                  Partagez le projet autour de vous. Le bouton ouvre la feuille de partage du
                  navigateur ou copie le lien, sans compteur ni réseau social.
                </p>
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
