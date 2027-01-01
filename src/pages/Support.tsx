import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowDown, ChevronRight, ExternalLink, Handshake, HeartHandshake, Loader2, Send } from "lucide-react";
import { PublicFooter, PublicHeader, ShareButton } from "../components/PublicChrome";
import { SupportCta } from "../components/SupportCta";
import { FilmAtmosphere } from "../components/cinematic/FilmAtmosphere";
import {
  CONTACT_EMAIL,
  CONTACT_ENDPOINT,
  SUPPORT_DONATION_URL,
  SUPPORT_PAGE_DESCRIPTION,
  SUPPORT_PAGE_TITLE,
  ogImageFor,
} from "../content/presentation";
import { applySeo, siteBase } from "../lib/seo";
import { useEntrance, useScrollReveal } from "../lib/motion";
import { useFilmEffects, useFilmScroll } from "../lib/useFilm";
import { motionStyle } from "../lib/motionTokens";
import "./presentation.css";
import "./cinematic.css";

const AUDIENCES = [
  {
    id: "particuliers",
    kicker: "Particuliers",
    title: "Contribuer à votre échelle.",
    items: [
      {
        label: "Soutien financier",
        text: "Participer aux frais de développement, par contact uniquement.",
      },
      { label: "Matériel", text: "Composants, outillage, impression 3D." },
      { label: "Compétences", text: "Électronique, design, code, rédaction, tests." },
      { label: "Idées", text: "Partager un usage, une amélioration, un retour." },
    ],
  },
  {
    id: "entreprises",
    kicker: "Entreprises",
    title: "Construire un partenariat.",
    items: [
      {
        label: "Partenariats",
        text: "Techniques, matériels, commerciaux et financiers.",
      },
      { label: "Matériel & accompagnement", text: "Prêt de matériel, conseil ou mécénat." },
      {
        label: "Prototype",
        text: "Échanges autour du projet, sans produit commercialisé aujourd'hui.",
      },
    ],
  },
  {
    id: "passionnes",
    kicker: "Passionnés",
    title: "Tester, conseiller, participer.",
    items: [
      { label: "Tests", text: "Essayer le prototype sur votre matériel." },
      { label: "Conseils", text: "Électronique, IA locale, interface." },
      { label: "Contribution", text: "Retours, idées et participation au développement." },
    ],
  },
] as const;

const NOT_OFFERED = [
  "Aucun paiement n'est traité directement par ce site.",
  "Aucun reçu fiscal, aucune boutique.",
  "Aucun réseau social ni compteur de partage.",
  "Aucune coordonnée inventée : le contact officiel est milescorp.contact@gmail.com.",
];

const PARTNER_OFFERS = [
  {
    title: "Partenaire technique",
    cta: "Proposer un partenariat technique",
    text: "Compétences en IA locale, électronique, logiciel ou infrastructure pour accélérer le prototype.",
  },
  {
    title: "Partenaire matériel",
    cta: "Devenir partenaire matériel",
    text: "Prêt ou don de composants, capteurs, outils d'impression 3D ou matériel de test.",
  },
  {
    title: "Collaboration commerciale",
    cta: "Discuter d'une collaboration",
    text: "Explorer ensemble des usages professionnels de l'assistant, sans produit commercialisé aujourd'hui.",
  },
  {
    title: "Soutien financier / sponsoring",
    cta: "Parler de sponsoring",
    text: "Aider à financer les prototypes et les tests. Les modalités et contreparties restent à définir.",
  },
];

export function ContactForm({ topic }: { topic?: string | null }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState("particulier");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [tone, setTone] = useState<"info" | "ok" | "error">("info");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!topic) return;
    setProfile("entreprise");
    setMessage((previous) =>
      previous.trim()
        ? previous
        : `Bonjour,\n\nJe souhaite devenir ${topic.toLowerCase()} pour le projet MILES.\n\n`,
    );
  }, [topic]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();
    if (!cleanName) {
      setTone("error");
      setStatus("Indiquez votre nom ou pseudo.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setTone("error");
      setStatus("Indiquez une adresse e-mail valide pour pouvoir vous répondre.");
      return;
    }
    if (cleanMessage.length < 10) {
      setTone("error");
      setStatus("Votre message doit contenir au moins 10 caractères.");
      return;
    }
    if (!CONTACT_ENDPOINT) {
      const subject = topic ? `Partenariat MILES - ${topic}` : "Contact MILES";
      const body = [
        `Nom : ${cleanName}`,
        `E-mail : ${cleanEmail}`,
        `Profil : ${profile}`,
        "",
        cleanMessage,
      ].join("\n");
      window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      setTone("ok");
      setStatus(`Votre messagerie s'ouvre avec le message prérempli pour ${CONTACT_EMAIL}.`);
      return;
    }
    setSending(true);
    setStatus("");
    try {
      const response = await fetch(CONTACT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          profile,
          message: cleanMessage,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setTone("ok");
      setStatus("Message envoyé. Merci de votre intérêt pour MILES !");
      setName("");
      setEmail("");
      setMessage("");
    } catch {
      setTone("error");
      setStatus("Envoi impossible pour le moment. Réessayez plus tard.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="mp-form" onSubmit={onSubmit} noValidate>
      {topic ? (
        <p className="mp-form-topic" role="status">
          Partenariat sélectionné : <strong>{topic}</strong>
        </p>
      ) : null}
      <div className="mp-form-grid">
        <label className="mp-field">
          <span>Nom ou pseudo</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
          />
        </label>
        <label className="mp-field">
          <span>E-mail</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
        </label>
      </div>
      <label className="mp-field">
        <span>Vous êtes</span>
        <select value={profile} onChange={(event) => setProfile(event.target.value)}>
          <option value="particulier">Particulier</option>
          <option value="entreprise">Entreprise</option>
          <option value="passionne">Passionné / communauté</option>
          <option value="presse">Presse ou partenaire</option>
        </select>
      </label>
      <label className="mp-field">
        <span>Votre message</span>
        <textarea
          rows={5}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Une idée, une proposition d'aide, un partenariat…"
          required
        />
      </label>
      <div className="mp-form-actions">
        <button
          type="submit"
          className="mp-button mp-button--primary"
          disabled={sending}
        >
          {sending ? (
            <Loader2 size={16} className="mp-spin" aria-hidden="true" />
          ) : (
            <Send size={16} aria-hidden="true" />
          )}
          Envoyer le message
        </button>
        <p className={`mp-form-status mp-form-status--${tone}`} role="status" aria-live="polite">
          {status}
        </p>
      </div>
      <p className="mp-note">
        Le bouton ouvre votre messagerie avec le message prérempli à destination de
        milescorp.contact@gmail.com. Aucune donnée n'est stockée par ce site.
      </p>
    </form>
  );
}

/**
 * Page de soutien (/soutenir) : accessible sans compte, trois catégories de
 * contributeurs, aucun paiement, aucune coordonnée inventée, partage natif
 * ou copie du lien. Le contact officiel reste un emplacement honnête tant que
 * l'adresse de Milescorp n'est pas fournie (Q-26).
 */
export function SupportPage() {
  const entered = useEntrance(true);
  const location = useLocation();
  const [partnerTopic, setPartnerTopic] = useState<string | null>(null);
  useScrollReveal();
  useFilmScroll(true);
  useFilmEffects(true);
  useEffect(() => {
    const base = siteBase();
    applySeo({
      title: SUPPORT_PAGE_TITLE,
      description: SUPPORT_PAGE_DESCRIPTION,
      canonical: `${base}/soutenir`,
      image: ogImageFor(base),
    });
    const theme = document.querySelector('meta[name="theme-color"]');
    const previous = theme?.getAttribute("content") ?? null;
    theme?.setAttribute("content", "#040506");
    return () => {
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
  }, []);

  useEffect(() => {
    if (!location.hash) return undefined;
    const id = decodeURIComponent(location.hash.slice(1));
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 420);
    return () => window.clearTimeout(timer);
  }, [location.hash]);

  const choosePartner = (title: string) => {
    setPartnerTopic(title);
    window.setTimeout(() => {
      document.getElementById("contact")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  return (
    <>
      <FilmAtmosphere variant="violet" />
      <main
        id="mp-contenu"
        className="mp mp--support mp-film"
        data-entered={entered ? "true" : undefined}
        style={motionStyle()}
      >
      <a className="mp-skip" href="#mp-hero">
        Aller au contenu
      </a>
      <PublicHeader variant="support" />

      <section id="mp-hero" className="mp-support-hero" aria-labelledby="soutien-titre">
        <div className="mp-wrap">
          <p className="mp-eyebrow">Soutenir le projet</p>
          <h1 id="soutien-titre" className="mp-split-hero">Soutenir MILES.</h1>
          <p className="mp-lead">
            MILES est porté par Stan et Adam. Voici comment aider : donnez votre avis, proposez une
            idée, un coup de main ou un partenariat.
          </p>
          <div className="mp-actions mp-actions--start">
            <Link className="mp-button mp-button--primary" to="/carte#avis">
              Donner mon avis
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
            <a className="mp-button mp-button--secondary" href="#contribuer">
              <ArrowDown size={16} aria-hidden="true" />
              Voir les façons de contribuer
            </a>
          </div>
        </div>
      </section>

      <section id="participer" className="mp-support-section" aria-labelledby="titre-participer">
        <div className="mp-wrap">
          <p className="mp-eyebrow" data-reveal>Votre avis d'abord</p>
          <h2 id="titre-participer" data-split>Donnez votre avis.</h2>
          <p className="mp-prose" data-reveal>
            Dites si MILES vous parle — « J'aime » ou « J'aime pas ». Une fois votre avis vérifié,
            vous recevez en plus votre carte de soutien numérotée en PNG, sans compte ni mot de
            passe.
          </p>
          <div className="mp-support-participation">
            <SupportCta variant="support" />
          </div>
          <div className="mp-participation-link" data-reveal>
            <Link className="mp-link" to="/#participer">
              Voir les idées publiées
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section id="contribuer" className="mp-support-section" aria-labelledby="titre-contribuer">
        <div className="mp-wrap">
          <p className="mp-eyebrow" data-reveal>Trois façons de contribuer</p>
          <h2 id="titre-contribuer" data-split>Chacun peut aider à sa manière.</h2>
          <div className="mp-audiences">
            {AUDIENCES.map((audience) => (
              <article key={audience.id} className="mp-audience" data-reveal aria-labelledby={`audience-${audience.id}`}>
                <p className="mp-card-kicker">{audience.kicker}</p>
                <h3 id={`audience-${audience.id}`}>{audience.title}</h3>
                <ul>
                  {audience.items.map((item) => (
                    <li key={item.label}>
                      <strong>{item.label}</strong>
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
                <a
                  className="mp-audience-link"
                  href={audience.id === "entreprises" ? "#partenaires" : "#contact"}
                >
                  {audience.id === "entreprises" ? "Voir les partenariats" : "Nous contacter"}
                  <ChevronRight size={14} aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="financer" className="mp-support-section mp-support-section--alt" aria-labelledby="titre-financer">
        <div className="mp-wrap">
          <p className="mp-eyebrow" data-reveal>Participation financière</p>
          <h2 id="titre-financer" data-split>Aider à financer le prototype.</h2>
          <p className="mp-prose" data-reveal>
            Le soutien financier achète composants, outillage et temps de test. Aucun paiement
            n'est traité par ce site.
          </p>
          <div className="mp-support-grid">
            <article className="mp-audience" data-reveal>
              <p className="mp-card-kicker">Cagnotte / don</p>
              <h3>Participer financièrement</h3>
              {SUPPORT_DONATION_URL ? (
                <>
                  <p>
                    La cagnotte officielle est ouverte sur une plateforme externe. Vous
                    serez redirigé vers ce service pour effectuer un éventuel don.
                  </p>
                  <a
                    className="mp-button mp-button--primary"
                    href={SUPPORT_DONATION_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <HeartHandshake size={16} aria-hidden="true" />
                    Ouvrir la cagnotte
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </>
              ) : (
                <>
                  <p className="mp-contact-pending">Lien à venir</p>
                  <p>Lien officiel à venir. Aucun paiement demandé pour l'instant.</p>
                </>
              )}
            </article>
            <article className="mp-audience" data-reveal>
              <p className="mp-card-kicker">Contact direct</p>
              <h3>Parler du projet</h3>
              <p>
                <a className="mp-contact-email mp-contact-email--inline" href={`mailto:${CONTACT_EMAIL}`}>
                  {CONTACT_EMAIL}
                </a>
              </p>
              <p>Écrivez-nous ou utilisez le formulaire ci-dessous.</p>
              <a className="mp-link" href="#contact">
                Aller au formulaire
                <ChevronRight size={16} aria-hidden="true" />
              </a>
            </article>
          </div>
        </div>
      </section>

      <section id="partenaires" className="mp-support-section" aria-labelledby="titre-partenaires">
        <div className="mp-wrap">
          <p className="mp-eyebrow" data-reveal>Entreprises et partenaires</p>
          <h2 id="titre-partenaires" data-split>Offres de partenariat et sponsoring.</h2>
          <p className="mp-prose" data-reveal>
            Les partenariats se construisent au cas par cas, sans contrepartie promise d'avance.
          </p>
          <div className="mp-cards mp-cards--2">
            {PARTNER_OFFERS.map((offer) => (
              <article
                key={offer.title}
                className={`mp-card mp-card--partner${partnerTopic === offer.title ? " is-selected" : ""}`}
                data-reveal
              >
                <p className="mp-card-kicker">
                  <Handshake size={13} aria-hidden="true" /> Partenariat
                </p>
                <h3>{offer.title}</h3>
                <p>{offer.text}</p>
                <a
                  href="#contact"
                  className="mp-partner-cta"
                  onClick={(event) => {
                    event.preventDefault();
                    choosePartner(offer.title);
                  }}
                >
                  {offer.cta}
                  <ChevronRight size={15} aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>
          <div className="mp-actions mp-actions--start" data-reveal>
            <Link className="mp-button mp-button--secondary" to="/partenaires">
              <Handshake size={16} aria-hidden="true" />
              Voir la page Partenaires
            </Link>
          </div>
          <p className="mp-note" data-reveal>
            Pour proposer un partenariat, utilisez le formulaire ci-dessous.
          </p>
        </div>
      </section>

      <section className="mp-support-section mp-support-section--alt" aria-labelledby="titre-honnete">
        <div className="mp-wrap mp-honest">
          <div>
            <p className="mp-eyebrow" data-reveal>Un soutien honnête</p>
            <h2 id="titre-honnete" data-split>Ce que nous ne proposons pas encore.</h2>
            <p className="mp-prose" data-reveal>
              Soutien financier encadré, sans paiement en ligne ni contrepartie promise. Contact
              officiel : milescorp.contact@gmail.com.
            </p>
          </div>
          <ul className="mp-checklist" data-reveal>
            {NOT_OFFERED.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <section id="contact" className="mp-support-section" aria-labelledby="titre-contact">
        <div className="mp-wrap">
          <p className="mp-eyebrow" data-reveal>Contact</p>
          <h2 id="titre-contact" data-split>Échanger avec nous.</h2>
          <div className="mp-contact mp-contact--form">
            <div>
              <p className="mp-prose" data-reveal>
                Une idée, une compétence, un partenariat ? Écrivez-nous via le formulaire ou par
                e-mail. Aucune donnée n'est stockée par ce site.
              </p>
              <div className="mp-contact-card" data-reveal>
                <p className="mp-card-kicker">Contact officiel</p>
                <p>
                  <a className="mp-contact-email mp-contact-email--inline" href={`mailto:${CONTACT_EMAIL}`}>
                    {CONTACT_EMAIL}
                  </a>
                </p>
                <p>Contact officiel pour le soutien, les partenariats et la presse.</p>
              </div>
            </div>
            <div data-reveal>
              <ContactForm topic={partnerTopic} />
            </div>
          </div>
        </div>
      </section>

      <section className="mp-support-section mp-support-section--alt" aria-labelledby="titre-partage">
        <div className="mp-wrap mp-support-share">
          <div>
            <p className="mp-eyebrow" data-reveal>Partager</p>
            <h2 id="titre-partage" data-split>Faire connaître le projet.</h2>
            <p className="mp-prose" data-reveal>
              Ouvre la feuille de partage du navigateur ou copie le lien. Aucun compteur.
            </p>
          </div>
          <ShareButton />
        </div>
      </section>

      <PublicFooter />
      </main>
    </>
  );
}
