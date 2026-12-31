import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  Copy,
  Cpu,
  Download,
  FileText,
  Handshake,
  Mail,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { PublicFooter, PublicHeader } from "../components/PublicChrome";
import { FilmAtmosphere } from "../components/cinematic/FilmAtmosphere";
import { ContactForm } from "./Support";
import { CONTACT_EMAIL } from "../content/presentation";
import { applySeo, siteBase } from "../lib/seo";
import { useEntrance, useScrollReveal } from "../lib/motion";
import { useFilmEffects, useFilmScroll } from "../lib/useFilm";
import { motionStyle } from "../lib/motionTokens";
import "./presentation.css";
import "./cinematic.css";

const PRESS_KIT_URL = "/assets/press/miles-press-kit.zip";

const PROJECT_FACTS = `MILES — fiche projet

MILES est un assistant personnel local imaginé par Stan et Adam (Milescorp) :
une intelligence qui tourne sur votre ordinateur, un boîtier physique (la
Miles Box) et une interface de contrôle (Miles Companion).

Statut : projet en développement, non commercialisé.
Aujourd'hui : échanges textuels et mémoire fonctionnels ; assemblage de la
Miles Box et développement de Miles Companion.
Prochainement : actions sur l'ordinateur, mises à jour de la box, tests.

Site : https://miles-companion.netlify.app
Code public du site : https://github.com/Miles-corp/miles-companion-site
Contact presse et partenariats : ${CONTACT_EMAIL}`;

const OFFERS = [
  {
    id: "materiel",
    title: "Partenaire matériel",
    cta: "Devenir partenaire matériel",
    text: "Prêt ou don de composants, capteurs, outils d'impression 3D ou matériel de test pour faire avancer le prototype.",
    points: ["Composants électroniques & capteurs", "Impression 3D / usinage", "Matériel de test et de mesure"],
  },
  {
    id: "technique",
    title: "Partenaire technique",
    cta: "Proposer un partenariat technique",
    text: "Compétences en IA locale, électronique, logiciel embarqué ou infrastructure pour accélérer la construction.",
    points: ["IA locale & modèles", "Électronique / firmware", "Développement logiciel & tests"],
  },
  {
    id: "financier",
    title: "Soutien financier / sponsoring",
    cta: "Parler de sponsoring",
    text: "Aider à financer les prototypes, les composants et les campagnes de tests. Les modalités restent à définir ensemble.",
    points: ["Achat de composants", "Outillage & prototypage", "Contreparties à co-construire"],
  },
  {
    id: "commercial",
    title: "Collaboration commerciale",
    cta: "Discuter d'une collaboration",
    text: "Explorer des usages professionnels de l'assistant, sans produit commercialisé aujourd'hui.",
    points: ["Cas d'usage métier", "Pilote ou démonstration", "Partenariat de distribution à terme"],
  },
];

const NEEDS = [
  {
    id: "materiel",
    label: "Matériel",
    icon: Cpu,
    intro: "Du composant au banc de test : chaque pièce fait gagner du temps au prototype.",
    items: [
      { title: "Calcul & affichage", text: "Mini-PC, Raspberry Pi, écrans, alimentation, câbles, stockage." },
      { title: "Interaction", text: "Micros, enceintes, boutons, capteurs de présence ou de température." },
      { title: "Fabrication", text: "Imprimante 3D, filament, résine, outillage, visserie, découpe." },
      { title: "Mesure & test", text: "Multimètre, alimentation de labo, fer à souder, appareils de mesure." },
    ],
  },
  {
    id: "competences",
    label: "Compétences",
    icon: Wrench,
    intro: "Quelques heures ou un vrai coup de main sur un sujet précis, sans engagement de longue durée.",
    items: [
      { title: "IA locale", text: "Optimisation de modèles, quantification, orchestration, mémoire." },
      { title: "Électronique & firmware", text: "Cartes, capteurs, Linux embarqué, mise à jour OTA." },
      { title: "Logiciel & interface", text: "Web, accessibilité, tests, outillage développeur." },
      { title: "Design & contenu", text: "Photo, vidéo, direction artistique, rédaction, documentation." },
    ],
  },
  {
    id: "financement",
    label: "Financement",
    icon: Coins,
    intro: "Pas de cagnotte en ligne pour l'instant : tout se discute directement et reste tracé.",
    items: [
      { title: "Composants", text: "Financer un lot de pièces ou un boîtier complet pour les tests." },
      { title: "Outillage", text: "Imprimante 3D, outils de mesure, poste de prototypage." },
      { title: "Campagnes de tests", text: "Temps de test, déplacements, matériel de démonstration." },
      { title: "Mécénat", text: "Soutien structurant pour la suite, avec contreparties définies ensemble." },
    ],
  },
  {
    id: "visibilite",
    label: "Visibilité",
    icon: Megaphone,
    intro: "Parler du projet simplement, sans exagérer ce qui est prêt.",
    items: [
      { title: "Presse & médias", text: "Articles, interviews, vidéos autour du prototype et de la démarche." },
      { title: "Communautés", text: "Partage auprès de makers, développeurs, lycées, fablabs." },
      { title: "Démonstrations", text: "Accueillir une démo ou organiser une rencontre autour de MILES." },
      { title: "Retours honnêtes", text: "Tester et dire ce qui marche, ce qui manque, ce qui bloque." },
    ],
  },
];

const TIERS = [
  {
    id: "contributeur",
    name: "Contributeur",
    tag: "Premier pas",
    price: "Don, prêt ou coup de main",
    topic: "Partenaire matériel",
    text: "Vous apportez une pièce, un conseil ou quelques heures de test. Idéal pour découvrir le projet sans engagement lourd.",
    perks: [
      "Remerciement sur demande, avec accord préalable",
      "Point régulier sur l'usage de votre contribution",
      "Retours directs des tests du prototype",
    ],
  },
  {
    id: "partenaire",
    name: "Partenaire",
    tag: "Le plus concret",
    price: "Matériel · compétences · financement",
    topic: "Partenaire technique",
    featured: true,
    text: "Vous accompagnez une étape du prototype : lot de composants, expertise technique, outillage ou financement ciblé.",
    perks: [
      "Nom ou logo sur la page Partenaires (avec accord)",
      "Point d'avancement régulier et échanges directs",
      "Kit presse et visuels fournis",
      "Test du prototype quand il est disponible",
    ],
  },
  {
    id: "lancement",
    name: "Partenaire de lancement",
    tag: "Sur mesure",
    price: "Mécénat ou soutien structurant",
    topic: "Soutien financier / sponsoring",
    text: "Vous participez à une étape clé : conception, lot pilote, démonstration ou ouverture de nouveaux usages.",
    perks: [
      "Co-construction du périmètre et des attentes",
      "Contreparties définies ensemble, sans promesse prématurée",
      "Visibilité renforcée au moment du lancement",
      "Aucune exclusivité ni part de société promise",
    ],
  },
];

const ROADMAP = [
  {
    phase: "01",
    status: "done",
    statusLabel: "Fait",
    period: "Point de départ",
    title: "Deux idées, un projet",
    text: "Stan et Adam réunissent leurs visions d'un assistant personnel local autour d'un prototype commun.",
    details: [
      "Cadrage de l'assistant personnel et de la Miles Box",
      "Premiers échanges avec des makers et des curieux",
      "Choix d'un projet ouvert et documenté",
    ],
  },
  {
    phase: "02",
    status: "done",
    statusLabel: "Aujourd'hui",
    period: "Aujourd'hui",
    title: "Prototype fonctionnel",
    text: "Les échanges textuels et la mémoire fonctionnent ; la Miles Box est assemblée et le site public est en ligne.",
    details: [
      "Assistant : échanges textuels et mémoire",
      "Boîtier imprimé en 3D et électronique associée",
      "Site de présentation, récit et page Partenaires",
    ],
  },
  {
    phase: "03",
    status: "wip",
    statusLabel: "En cours",
    period: "En cours",
    title: "Mises à jour & contrôle",
    text: "Stabilisation de la mise à jour de la box (Miles Updates), interface de contrôle et tests de robustesse.",
    details: [
      "Mises à jour OTA avec retour arrière possible",
      "Interface Miles Companion et contrôle de la box",
      "Documentation technique et tests reproductibles",
    ],
  },
  {
    phase: "04",
    status: "next",
    statusLabel: "Prochainement",
    period: "Prochainement",
    title: "Pilotes & partenaires",
    text: "Actions sur l'ordinateur, boîtier v2, tests utilisateurs et premières démonstrations accompagnées.",
    details: [
      "Actions sur l'ordinateur annoncées pour une prochaine version",
      "Tests utilisateurs et retours terrain",
      "Pilotes avec des partenaires, sans produit commercialisé",
    ],
  },
];

const STEPS = [
  {
    index: "01",
    title: "Prendre contact",
    text: "Décrivez votre structure, votre besoin ou ce que vous pouvez apporter au projet.",
  },
  {
    index: "02",
    title: "Cadrer ensemble",
    text: "Nous échangeons sur le périmètre, les attentes et ce qui est réaliste à ce stade du prototype.",
  },
  {
    index: "03",
    title: "Prototyper",
    text: "Matériel, compétences ou financement : chaque contribution est tracée et utilisée pour le prototype.",
  },
  {
    index: "04",
    title: "Valoriser",
    text: "Visibilité, retours d'expérience et contreparties sont définis d'un commun accord, sans promesse prématurée.",
  },
];

const REASONS = [
  "Un projet ouvert et documenté, sans boîte noire",
  "Un assistant personnel local, maîtrisé par son utilisateur",
  "Un prototype concret : boîtier imprimé en 3D, IA locale, interface de contrôle",
  "Une équipe de deux créateurs, accessible et directe",
];

const FAQ = [
  {
    q: "Qu'est-ce que MILES, en une phrase ?",
    a: "Un assistant personnel local : une intelligence qui tourne sur votre ordinateur, un boîtier physique (la Miles Box) et une interface de contrôle (Miles Companion).",
  },
  {
    q: "Le projet est-il commercialisé ?",
    a: "Non. MILES n'est pas encore commercialisé : aucun produit fini n'est vendu, aucun prix n'est fixé et aucune date de lancement n'est promise.",
  },
  {
    q: "Qu'est-ce qu'un partenariat avec MILES ?",
    a: "C'est un échange clair : vous apportez du matériel, des compétences, un financement ou de la visibilité, et nous définissons ensemble ce qui est utile, traçable et juste pour les deux parties.",
  },
  {
    q: "Quels types de contributions sont vraiment utiles ?",
    a: "Des composants (mini-PC, capteurs, micros, écrans), de l'outillage, des compétences en IA locale ou électronique, du temps de test, et plus tard un soutien financier ciblé.",
  },
  {
    q: "Comment se passe la suite concrètement ?",
    a: "Vous écrivez à milescorp.contact@gmail.com ou via le formulaire. Nous répondons, puis nous cadrons un échange court pour vérifier que le partenariat a du sens avant tout engagement.",
  },
  {
    q: "Puis-je tester la box ou organiser une démonstration ?",
    a: "C'est possible ponctuellement, notamment pour les partenaires et les structures locales. La box évolue encore : les démonstrations se préparent ensemble.",
  },
  {
    q: "Puis-je être cité ou utiliser le logo MILES ?",
    a: "Oui pour parler du projet, avec accord préalable et sans redessiner le logo. Le kit presse contient les fichiers officiels et une fiche projet prête à l'emploi.",
  },
];

type CopyKind = "email" | "facts" | null;

export function PartnersPage() {
  const entered = useEntrance(true);
  const [topic, setTopic] = useState<string | null>(null);
  const [selectedOffer, setSelectedOffer] = useState<string | null>(null);
  const [selectedTier, setSelectedTier] = useState<string | null>(null);
  const [needId, setNeedId] = useState(NEEDS[0].id);
  const [roadmapIndex, setRoadmapIndex] = useState(ROADMAP.length - 1);
  const [copied, setCopied] = useState<CopyKind>(null);
  useScrollReveal();
  useFilmScroll(true);
  useFilmEffects(true);

  const need = useMemo(() => NEEDS.find((item) => item.id === needId) ?? NEEDS[0], [needId]);
  const step = ROADMAP[roadmapIndex] ?? ROADMAP[0];

  useEffect(() => {
    const base = siteBase();
    applySeo({
      title: "Devenir partenaire — MILES",
      description:
        "Partenariats matériel, technique, financier ou commercial avec MILES : un assistant personnel local porté par Stan et Adam.",
      canonical: `${base}/partenaires`,
      image: `${base}/assets/img/og-miles-box.jpg`,
    });
    const theme = document.querySelector('meta[name="theme-color"]');
    const previous = theme?.getAttribute("content") ?? null;
    theme?.setAttribute("content", "#040506");
    return () => {
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
  }, []);

  const scrollToContact = () => {
    window.setTimeout(() => {
      document.getElementById("contact-partenaire")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const chooseOffer = (title: string) => {
    setTopic(title);
    setSelectedOffer(title);
    scrollToContact();
  };

  const chooseTier = (tier: (typeof TIERS)[number]) => {
    setSelectedTier(tier.id);
    setTopic(tier.topic);
    scrollToContact();
  };

  const copyText = async (text: string, kind: Exclude<CopyKind, null>) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2400);
    } catch {
      setCopied(null);
      window.prompt("Copiez ce texte :", text);
    }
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
        <a className="mp-skip" href="#besoins">
          Aller au contenu
        </a>
        <PublicHeader variant="partners" />

        <section id="mp-hero" className="mp-support-hero" aria-labelledby="partenaires-titre">
          <div className="mp-wrap">
            <p className="mp-eyebrow">Partenaires & sponsoring</p>
            <h1 id="partenaires-titre" className="mp-split-hero">
              Construire MILES avec vous.
            </h1>
            <p className="mp-lead">
              MILES est un assistant personnel local porté par Stan et Adam. Nous ouvrons le projet
              aux entreprises, artisans, laboratoires et passionnés qui veulent contribuer au matériel, aux
              compétences, au financement ou à de nouveaux usages.
            </p>
            <div className="mp-actions mp-actions--start">
              <a className="mp-button mp-button--primary" href="#offres">
                Voir les partenariats
                <ArrowDown size={16} aria-hidden="true" />
              </a>
              <a className="mp-button mp-button--secondary" href={PRESS_KIT_URL} download>
                <Download size={16} aria-hidden="true" />
                Kit presse
              </a>
              <a className="mp-button mp-button--secondary" href="#contact-partenaire">
                <Handshake size={16} aria-hidden="true" />
                Nous écrire
              </a>
            </div>
            <ul className="mp-partner-facts" aria-label="Repères">
              <li>
                <ShieldCheck size={15} aria-hidden="true" /> Projet en développement
              </li>
              <li>
                <Sparkles size={15} aria-hidden="true" /> Deux créateurs, échanges directs
              </li>
              <li>
                <Mail size={15} aria-hidden="true" /> {CONTACT_EMAIL}
              </li>
            </ul>
          </div>
        </section>

        <section id="besoins" className="mp-support-section" aria-labelledby="titre-besoins">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Ce dont nous avons besoin</p>
            <h2 id="titre-besoins" data-split>Un coup de main concret, pas une promesse.</h2>
            <p className="mp-prose" data-reveal>
              Vous n'avez pas besoin de connaître le projet en détail pour aider. Choisissez ce qui vous parle :
              une pièce, quelques heures, un conseil ou simplement l'envie de parler de MILES.
            </p>
            <div className="mp-needs-filter" role="tablist" aria-label="Catégories de besoins">
              {NEEDS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={needId === item.id}
                    className={`mp-chip${needId === item.id ? " is-active" : ""}`}
                    onClick={() => setNeedId(item.id)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="mp-needs-panel" role="tabpanel" aria-live="polite">
              <p className="mp-needs-intro">{need.intro}</p>
              <div className="mp-needs-grid">
                {need.items.map((item) => (
                  <article key={item.title} className="mp-need-card">
                    <span className="mp-need-dot" aria-hidden="true" />
                    <h3>{item.title}</h3>
                    <p>{item.text}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="offres" className="mp-support-section mp-support-section--alt" aria-labelledby="titre-offres">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Quatre façons de s'associer</p>
            <h2 id="titre-offres" data-split>Choisissez le partenariat qui vous ressemble.</h2>
            <div className="mp-cards mp-cards--2">
              {OFFERS.map((offer) => (
                <article
                  key={offer.id}
                  className={`mp-card mp-card--partner${selectedOffer === offer.title ? " is-selected" : ""}`}
                  data-reveal
                >
                  <p className="mp-card-kicker">
                    <Handshake size={13} aria-hidden="true" /> Partenariat
                  </p>
                  <h3>{offer.title}</h3>
                  <p>{offer.text}</p>
                  <ul className="mp-partner-points">
                    {offer.points.map((point) => (
                      <li key={point}>
                        <Check size={14} aria-hidden="true" />
                        {point}
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="mp-partner-cta" onClick={() => chooseOffer(offer.title)}>
                    {offer.cta}
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="paliers" className="mp-support-section" aria-labelledby="titre-paliers">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Paliers indicatifs</p>
            <h2 id="titre-paliers" data-split>Trois niveaux d'implication, sans case rigide.</h2>
            <p className="mp-prose" data-reveal>
              Les paliers ci-dessous servent de repère pour savoir ce qui est réaliste aujourd'hui. Aucun
              paiement n'est encaissé sur ce site et aucune offre commerciale n'est encore packagée : chaque
              partenariat est discuté au cas par cas.
            </p>
            <div className="mp-tiers">
              {TIERS.map((tier) => (
                <article
                  key={tier.id}
                  className={`mp-tier${tier.featured ? " is-featured" : ""}${selectedTier === tier.id ? " is-selected" : ""}`}
                  data-reveal
                >
                  <div className="mp-tier-head">
                    <span className="mp-tier-tag">{tier.tag}</span>
                    <h3>{tier.name}</h3>
                    <p className="mp-tier-price">{tier.price}</p>
                  </div>
                  <p className="mp-tier-text">{tier.text}</p>
                  <ul className="mp-partner-points">
                    {tier.perks.map((perk) => (
                      <li key={perk}>
                        <Check size={14} aria-hidden="true" />
                        {perk}
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="mp-partner-cta" onClick={() => chooseTier(tier)}>
                    {selectedTier === tier.id ? "Palier sélectionné" : "Choisir ce palier"}
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="feuille-de-route" className="mp-support-section mp-support-section--alt" aria-labelledby="titre-roadmap">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Feuille de route interactive</p>
            <h2 id="titre-roadmap" data-split>Où en est MILES, honnêtement.</h2>
            <p className="mp-prose" data-reveal>
              Cliquez sur une étape pour voir ce qui est fait, ce qui est en cours et ce qui reste à construire.
              Les éléments « prochainement » ne sont pas encore opérationnels.
            </p>
            <div className="mp-roadmap">
              <div className="mp-roadmap-progress" aria-hidden="true">
                <span style={{ width: `${((roadmapIndex + 1) / ROADMAP.length) * 100}%` }} />
              </div>
              <div className="mp-roadmap-track" role="tablist" aria-label="Étapes de la feuille de route">
                {ROADMAP.map((item, index) => (
                  <button
                    key={item.phase}
                    type="button"
                    role="tab"
                    aria-selected={roadmapIndex === index}
                    className={`mp-roadmap-step is-${item.status}${roadmapIndex === index ? " is-active" : ""}`}
                    onClick={() => setRoadmapIndex(index)}
                  >
                    <span className="mp-roadmap-dot" aria-hidden="true">
                      {item.status === "done" ? <Check size={13} /> : item.phase}
                    </span>
                    <span className="mp-roadmap-period">{item.period}</span>
                    <strong>{item.title}</strong>
                    <span className="mp-roadmap-status">{item.statusLabel}</span>
                  </button>
                ))}
              </div>
              <div className="mp-roadmap-detail" role="tabpanel">
                <div>
                  <p className="mp-card-kicker">Phase {step.phase}</p>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
                <ul className="mp-checklist">
                  {step.details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="kit-presse" className="mp-support-section" aria-labelledby="titre-kit">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Kit presse & médias</p>
            <h2 id="titre-kit" data-split>Parler de MILES sans déformer le projet.</h2>
            <div className="mp-press">
              <div className="mp-press-preview" data-reveal>
                <figure>
                  <img src="/assets/miles-logo.png" alt="Logo MILES" width={1024} height={1024} loading="lazy" />
                  <figcaption>Logo officiel</figcaption>
                </figure>
                <figure>
                  <img
                    src="/assets/img/box-hero-light-960.webp"
                    alt="Rendu studio du boîtier Miles Box fermé"
                    width={960}
                    height={960}
                    loading="lazy"
                  />
                  <figcaption>Boîtier fermé</figcaption>
                </figure>
                <figure>
                  <img
                    src="/assets/img/box-lid-light-960.webp"
                    alt="Couvercle seul de la Miles Box et monogramme MILES"
                    width={960}
                    height={645}
                    loading="lazy"
                  />
                  <figcaption>Couvercle</figcaption>
                </figure>
              </div>
              <div className="mp-press-copy" data-reveal>
                <p className="mp-prose">
                  Le kit contient le logo officiel (PNG 1024 px et original 64 px), trois rendus studio, le visuel
                  de partage et une fiche projet prête à citer. Merci de ne pas redessiner le logo et de créditer
                  « MILES / Milescorp ».
                </p>
                <ul className="mp-partner-points">
                  <li><Check size={14} aria-hidden="true" /> Fichiers PNG / WebP / JPG libres pour parler du projet</li>
                  <li><Check size={14} aria-hidden="true" /> Fiche projet à jour sur l'avancement réel</li>
                  <li><Check size={14} aria-hidden="true" /> Contact presse direct : {CONTACT_EMAIL}</li>
                </ul>
                <div className="mp-actions mp-actions--start">
                  <a className="mp-button mp-button--primary" href={PRESS_KIT_URL} download>
                    <Download size={16} aria-hidden="true" />
                    Télécharger le kit presse
                  </a>
                  <button
                    type="button"
                    className="mp-button mp-button--secondary"
                    onClick={() => void copyText(PROJECT_FACTS, "facts")}
                  >
                    {copied === "facts" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                    {copied === "facts" ? "Fiche copiée" : "Copier la fiche projet"}
                  </button>
                  <button
                    type="button"
                    className="mp-button mp-button--secondary"
                    onClick={() => void copyText(CONTACT_EMAIL, "email")}
                  >
                    {copied === "email" ? <Check size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}
                    {copied === "email" ? "E-mail copié" : "Copier l'e-mail"}
                  </button>
                </div>
                <p className="mp-copy-status" role="status" aria-live="polite">
                  {copied === "facts"
                    ? "La fiche projet est dans le presse-papiers."
                    : copied === "email"
                      ? "L'adresse e-mail est dans le presse-papiers."
                      : ""}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mp-support-section mp-support-section--alt" aria-labelledby="titre-pourquoi">
          <div className="mp-wrap mp-honest">
            <div>
              <p className="mp-eyebrow" data-reveal>Pourquoi nous rejoindre</p>
              <h2 id="titre-pourquoi" data-split>Un projet concret, ouvert et utile.</h2>
              <p className="mp-prose" data-reveal>
                Nous construisons un assistant personnel qui tourne localement, dans un boîtier physique, avec
                une interface de contrôle claire. Les partenaires ne financent pas une promesse : ils
                accompagnent un prototype réel, documenté et testé pas à pas.
              </p>
              <ul className="mp-checklist" data-reveal>
                {REASONS.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
            <div className="mp-partner-steps" data-reveal>
              {STEPS.map((item) => (
                <article key={item.index} className="mp-partner-step">
                  <span className="mp-show-index">{item.index}</span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className="mp-support-section" aria-labelledby="titre-faq">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Questions fréquentes</p>
            <h2 id="titre-faq" data-split>Ce que les partenaires demandent souvent.</h2>
            <div className="mp-faq" data-reveal>
              {FAQ.map((item) => (
                <details key={item.q} className="mp-faq-item">
                  <summary>
                    <span>{item.q}</span>
                    <ChevronDown size={18} aria-hidden="true" />
                  </summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="contact-partenaire" className="mp-support-section mp-support-section--alt" aria-labelledby="titre-contact-partenaire">
          <div className="mp-wrap">
            <p className="mp-eyebrow" data-reveal>Contact partenariat</p>
            <h2 id="titre-contact-partenaire" data-split>Parlons de votre partenariat.</h2>
            <div className="mp-contact mp-contact--form">
              <div>
                <p className="mp-prose" data-reveal>
                  Sélectionnez un type de partenariat ci-dessus ou décrivez directement votre proposition. Le
                  formulaire ouvre votre messagerie avec le message prérempli à destination de
                  {" "}
                  <a className="mp-link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
                </p>
                <div className="mp-contact-card mp-contact-card--email" data-reveal>
                  <p className="mp-card-kicker">
                    <Mail size={13} aria-hidden="true" /> Contact officiel
                  </p>
                  <a className="mp-contact-email" href={`mailto:${CONTACT_EMAIL}`}>
                    {CONTACT_EMAIL}
                  </a>
                  <p>
                    Matériel, compétences, financement, presse ou simple question : écrivez directement ou
                    utilisez le formulaire ci-contre. Réponse dès que possible.
                  </p>
                  <div className="mp-actions mp-actions--start">
                    <a className="mp-button mp-button--secondary" href={`mailto:${CONTACT_EMAIL}`}>
                      <Mail size={16} aria-hidden="true" />
                      Ouvrir la messagerie
                    </a>
                    <button
                      type="button"
                      className="mp-button mp-button--secondary"
                      onClick={() => void copyText(CONTACT_EMAIL, "email")}
                    >
                      {copied === "email" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                      {copied === "email" ? "Copié" : "Copier l'adresse"}
                    </button>
                  </div>
                </div>
                <div className="mp-contact-card" data-reveal>
                  <p className="mp-card-kicker">
                    <FileText size={13} aria-hidden="true" /> Autres ressources
                  </p>
                  <p>
                    Besoin de visuels ou d'une fiche prête à l'emploi ? Le <a className="mp-link" href="#kit-presse">kit presse</a>{" "}
                    est téléchargeable plus haut. Vous pouvez aussi découvrir les autres façons de contribuer sur la{" "}
                    <Link className="mp-link" to="/soutenir">page Soutenir</Link>.
                  </p>
                </div>
              </div>
              <div data-reveal>
                <ContactForm topic={topic} />
              </div>
            </div>
          </div>
        </section>

        <PublicFooter />
      </main>
    </>
  );
}
