import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CameraOff,
  Check,
  CircleAlert,
  CloudOff,
  Database,
  DoorOpen,
  Download,
  Fan,
  Gauge,
  KeyRound,
  Lightbulb,
  LogIn,
  Menu,
  Network,
  Package,
  PackageCheck,
  Play,
  Power,
  QrCode,
  ScanLine,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "../auth";
import "./presentation.css";

const FILM = "/assets/miles-film-sound.mp4";
const POSTER = "/assets/img/poster.jpg";
const HERO_IMG = "/assets/img/miles-box-hero.jpg";
const HERO_SRCSET =
  "/assets/img/miles-box-hero-560.webp 560w, /assets/img/miles-box-hero-1120.webp 1120w, /assets/img/miles-box-hero.webp 2000w";
const DETAIL_IMG = "/assets/img/miles-box-detail.jpg";
const DETAIL_SRCSET =
  "/assets/img/miles-box-detail-560.webp 560w, /assets/img/miles-box-detail-1120.webp 1120w, /assets/img/miles-box-detail.webp 2000w";
const PUBLIC_COPY = import.meta.env.VITE_PUBLIC_COPY === "1";

const CODE = "mp-code";

const NAV = [
  { href: "#mp-boitier", label: "Le boîtier" },
  { href: "#mp-fonctions", label: "Fonctions" },
  { href: "#mp-film", label: "Le film" },
  { href: "#mp-demarrer", label: "Démarrer" },
];

const PROOF = [
  "Aucun cloud",
  "Aucun compte public",
  "Aucune requête sortante",
];

const DETAILS: { icon: LucideIcon; name: string; detail: ReactNode }[] = [
  {
    icon: Sparkles,
    name: "Logo M",
    detail: "Le monogramme MILES en relief sur le capot.",
  },
  {
    icon: Power,
    name: "Bouton d'alimentation",
    detail: "Affleurant, avec un anneau lumineux cyan.",
  },
  {
    icon: Lightbulb,
    name: "LED d'état",
    detail: "Un point lumineux discret à côté du bouton.",
  },
  {
    icon: Fan,
    name: "Ventilation",
    detail: "Des grilles perforées sur le dessus et la face avant.",
  },
];

const STEPS: { icon: LucideIcon; index: string; title: string; body: string }[] = [
  {
    icon: Gauge,
    index: "01",
    title: "Mesurer",
    body: "Processeur, mémoire, disque, températures : chaque valeur est lue sur la machine. Un capteur absent affiche sa raison, jamais un chiffre inventé.",
  },
  {
    icon: Database,
    index: "02",
    title: "Se souvenir",
    body: "Missions, routines et mémoire vivent dans une base locale. Les journaux restent sur la box, jamais dans un cloud.",
  },
  {
    icon: ShieldCheck,
    index: "03",
    title: "Agir",
    body: "Une mission ne démarre qu'après confirmation explicite : le jeton est à usage unique et expire en soixante secondes. L'assistant propose, vous décidez.",
  },
];

const SPECS: { icon: LucideIcon; term: string; desc: ReactNode }[] = [
  {
    icon: Server,
    term: "Hébergement",
    desc: "La box elle-même — aucun cloud, aucun hébergeur tiers.",
  },
  {
    icon: Network,
    term: "Écoute",
    desc: (
      <>
        <code className={CODE}>127.0.0.1</code> par défaut ; l'ouverture au réseau local est une
        décision explicite, jamais un défaut.
      </>
    ),
  },
  {
    icon: Users,
    term: "Comptes",
    desc: "Créés sur la box. Deux administrateurs maximum ; les autres comptes restent utilisateurs.",
  },
  {
    icon: KeyRound,
    term: "Accès IA",
    desc: "Autorisés sur la box. L'interface n'affiche jamais la valeur d'un accès et ne reçoit jamais une clé.",
  },
  {
    icon: QrCode,
    term: "Appairage",
    desc: "Le QR du boîtier associe un téléphone ; l'appareil reste visible et révocable par un administrateur.",
  },
  {
    icon: PackageCheck,
    term: "Ressources",
    desc: "Polices, icônes et scripts servis localement ; la page ne charge rien depuis Internet.",
  },
];

const LIMITS: { icon: LucideIcon; title: string; body: ReactNode }[] = [
  {
    icon: CloudOff,
    title: "Aucun cloud",
    body: "Le site, les missions et la mémoire vivent sur la box : aucun hébergeur tiers.",
  },
  {
    icon: WifiOff,
    title: "Aucune écoute réseau par défaut",
    body: (
      <>
        L'écoute reste sur <code className={CODE}>127.0.0.1</code> ; l'ouverture au réseau local
        est une décision explicite, jamais un défaut.
      </>
    ),
  },
  {
    icon: CameraOff,
    title: "Aucune caméra du site en http local",
    body: "Le navigateur l'interdit ; le QR se scanne avec l'appareil photo du téléphone.",
  },
];

const START = [
  {
    icon: Terminal,
    title: "Générer le QR",
    body: "Depuis la box, avec l'adresse du réseau local.",
    code: "python -m app.interface.companion.pairing qr --out box-qr.png",
  },
  {
    icon: ScanLine,
    title: "Le coller au dos",
    body: (
      <>
        Avec l'appareil photo du téléphone. En <code className={CODE}>http</code> local, le
        navigateur interdit la caméra du site : celle du téléphone suffit.
      </>
    ),
  },
  {
    icon: LogIn,
    title: "Se connecter",
    body: "Avec le compte créé sur la box. L'appairage associe l'appareil, il ne donne aucun accès à lui seul.",
  },
];

function SectionHead({
  index,
  eyebrow,
  title,
  lead,
}: {
  index: string;
  eyebrow: string;
  title: string;
  lead?: string;
}) {
  return (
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
  );
}

export function PresentationPage() {
  const { me } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [film, setFilm] = useState(false);
  const [filmError, setFilmError] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    document.title = "Miles Box — l'assistant IA qui reste chez vous";
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  useEffect(() => {
    if (!film) return;
    const element = video.current;
    if (!element) return;
    const attempt = element.play();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(() => setFilmError(true));
    }
  }, [film]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <main id="contenu" className="mp">
      <a className="mp-skip" href="#mp-hero">
        Aller au contenu
      </a>

      <header className="mp-nav">
        <div className="mp-shell mp-nav-inner">
          <Link to="/" className="mp-brand" onClick={closeMenu}>
            <img src="/assets/miles.svg" alt="" width={38} height={38} />
            <span>
              <strong>Miles Companion</strong>
              <small>Cockpit local</small>
            </span>
          </Link>

          <nav className="mp-nav-links" aria-label="Sommaire">
            {NAV.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>

          <div className="mp-nav-actions">
            <Link to={me ? "/" : "/connexion"} className="mp-nav-cta">
              {me ? "Ouvrir le cockpit" : "Se connecter"}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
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

        {menuOpen ? (
          <nav id="mp-mobile-nav" className="mp-mobile-nav" aria-label="Sommaire mobile">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} onClick={closeMenu}>
                {item.label}
                <ArrowRight size={15} aria-hidden="true" />
              </a>
            ))}
            <Link to={me ? "/" : "/connexion"} onClick={closeMenu}>
              {me ? "Ouvrir le cockpit" : "Se connecter"}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </nav>
        ) : null}
      </header>

      <section id="mp-hero" className="mp-hero" aria-labelledby="mp-titre">
        <div className="mp-shell mp-hero-grid">
          <div>
            <p className="mp-eyebrow mp-eyebrow--signal">
              <span className="mp-signal" aria-hidden="true" />
              Miles Box · 001 — cockpit local
            </p>
            <h1 id="mp-titre" className="mp-title">
              L'intelligence
              <br />
              reste <em>chez vous.</em>
            </h1>
            <p className="mp-lead">
              Miles Companion est le cockpit de la Miles Box : il lit les capteurs réels de la
              machine, garde la mémoire des missions et laisse l'assistant agir — sous confirmation,
              sans passer par un serveur distant.
            </p>
            <div className="mp-actions">
              <Link to={me ? "/" : "/connexion"} className="mp-button mp-button--primary">
                <DoorOpen size={17} aria-hidden="true" />
                {PUBLIC_COPY ? "Connecter ma box" : "Ouvrir le cockpit"}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <a href="#mp-boitier" className="mp-button">
                <Package size={16} aria-hidden="true" />
                Voir la boîte
              </a>
            </div>
            <ul className="mp-proof" aria-label="Garanties du produit">
              {PROOF.map((item) => (
                <li key={item}>
                  <Check size={13} aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <figure className="mp-stage">
            <span className="mp-stage-halo" aria-hidden="true" />
            <div className="mp-photo-frame mp-photo-frame--hero">
              <img
                src={HERO_IMG}
                srcSet={HERO_SRCSET}
                sizes="(max-width: 900px) 92vw, 560px"
                fetchPriority="high"
                loading="eager"
                decoding="async"
                width={2000}
                height={1600}
                alt="Rendu du boîtier Miles Box : coque noire mate, logo MILES en relief, grille perforée, bouton d'alimentation et liseré lumineux cyan."
              />
            </div>
            <span className="mp-tag mp-tag--top">127.0.0.1</span>
            <span className="mp-tag mp-tag--bottom">14 s · avec son</span>
            <figcaption className="mp-caption">
              Le cockpit tourne sur cette machine, pas ailleurs.
            </figcaption>
          </figure>
        </div>

        <div className="mp-shell mp-hero-foot">
          <span className="mp-mono">MILES COMPANION / SITE LOCAL</span>
          <a href="#mp-boitier" className="mp-scroll">
            Découvrir
            <ArrowDown size={15} aria-hidden="true" />
          </a>
        </div>
      </section>

      <section className="mp-statement" aria-label="Manifeste">
        <div className="mp-shell">
          <p className="mp-statement-text">
            Le cloud n'est pas une fatalité. <span>La puissance reste sur votre bureau.</span>
          </p>
          <div className="mp-statement-meta">
            <span className="mp-mono">AUCUN CLOUD</span>
            <span className="mp-mono">AUCUN COMPTE PUBLIC</span>
            <span className="mp-mono">AUCUNE REQUÊTE SORTANTE</span>
          </div>
        </div>
      </section>

      <section id="mp-boitier" className="mp-section">
        <div className="mp-shell">
          <SectionHead
            index="01"
            eyebrow="Le matériel"
            title="Ce qui se voit."
            lead="Une coque noire mate, un monogramme en relief, une grille de ventilation et un filet de lumière. Le reste vit à l'intérieur."
          />

          <div className="mp-dossier">
            <figure className="mp-photo-frame mp-photo-frame--detail">
              <img
                src={DETAIL_IMG}
                srcSet={DETAIL_SRCSET}
                sizes="(max-width: 900px) 92vw, 560px"
                width={2000}
                height={1600}
                loading="lazy"
                decoding="async"
                alt="Détail du capot : logo MILES en relief, bouton d'alimentation à anneau cyan et grille de ventilation."
              />
              <figcaption>Le capot : logo, bouton et ventilation.</figcaption>
            </figure>

            <ul className="mp-detail-list">
              {DETAILS.map((item, index) => (
                <li className="mp-detail-row" key={item.name}>
                  <span className="mp-index" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="mp-detail-icon" aria-hidden="true">
                    <item.icon size={18} />
                  </span>
                  <div>
                    <h3>{item.name}</h3>
                    <p>{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <p className="mp-note">
            <QrCode size={15} aria-hidden="true" />
            L'appairage se fait par QR code : un scan associe le téléphone, le compte reste celui
            créé sur la box.
          </p>
        </div>
      </section>

      <section id="mp-fonctions" className="mp-section mp-section--bento">
        <div className="mp-shell">
          <SectionHead
            index="02"
            eyebrow="Ce que la box fait"
            title="Trois gestes. Une seule boîte."
            lead="Mesurer, se souvenir, agir — sans sortir de la machine."
          />

          <div className="mp-bento">
            {STEPS.map((step, index) => (
              <article
                key={step.title}
                className={`mp-bento-card ${index === 0 ? "mp-bento-card--wide" : ""}`}
              >
                <div className="mp-card-top">
                  <span className="mp-card-icon" aria-hidden="true">
                    <step.icon size={18} />
                  </span>
                  <span className="mp-mono">{step.index}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
                {index === 0 ? (
                  <div className="mp-meter" aria-hidden="true">
                    <span style={{ height: "42%" }} />
                    <span style={{ height: "68%" }} />
                    <span style={{ height: "54%" }} />
                    <span style={{ height: "81%" }} />
                    <span style={{ height: "63%" }} />
                  </div>
                ) : null}
                {index === 1 ? (
                  <div className="mp-stack" aria-hidden="true">
                    <span>Mission</span>
                    <span>Routine</span>
                    <span>Mémoire</span>
                  </div>
                ) : null}
                {index === 2 ? (
                  <div className="mp-token" aria-hidden="true">
                    <span className="mp-token-value">60 s</span>
                    <span className="mp-mono">USAGE UNIQUE</span>
                  </div>
                ) : null}
              </article>
            ))}

            <article className="mp-bento-card mp-bento-card--small">
              <span className="mp-card-icon" aria-hidden="true">
                <Users size={18} />
              </span>
              <h3>Deux administrateurs.</h3>
              <p>Les autres comptes restent utilisateurs. Les rôles sont créés sur la box.</p>
            </article>
            <article className="mp-bento-card mp-bento-card--small">
              <span className="mp-card-icon" aria-hidden="true">
                <Sparkles size={18} />
              </span>
              <h3>Prêt hors ligne.</h3>
              <p>Polices, icônes et scripts servis localement. Aucune ressource distante au chargement.</p>
            </article>
          </div>
        </div>
      </section>

      <section id="mp-fiche" className="mp-section">
        <div className="mp-shell">
          <SectionHead
            index="03"
            eyebrow="La fiche"
            title="Ce qui reste chez vous."
            lead="Les choix techniques qui rendent la promesse vérifiable."
          />

          <dl className="mp-spec-table">
            {SPECS.map((spec, index) => (
              <div className="mp-spec-row" key={spec.term}>
                <dt>
                  <span className="mp-index" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="mp-spec-icon" aria-hidden="true">
                    <spec.icon size={16} />
                  </span>
                  {spec.term}
                </dt>
                <dd>{spec.desc}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="mp-film" className="mp-film-section">
        <div className="mp-shell">
          <div className="mp-film-head">
            <span className="mp-mono">04 / LE FILM</span>
            <h2>Quatorze secondes, avec son.</h2>
            <p>L'ouverture du site le joue une fois par session, toujours interruptible. Ici, il ne démarre qu'au clic.</p>
          </div>

          <div className="mp-film-frame">
            {film ? (
              <video
                ref={video}
                src={FILM}
                poster={POSTER}
                controls
                playsInline
                preload="metadata"
                onError={() => setFilmError(true)}
                aria-label="Film de lancement, quatorze secondes, avec son"
              />
            ) : (
              <button
                type="button"
                className="mp-film-poster"
                onClick={() => setFilm(true)}
                aria-label="Lire le film de lancement, quatorze secondes, avec son"
              >
                <img
                  src={POSTER}
                  alt=""
                  width={1920}
                  height={1080}
                  loading="lazy"
                  decoding="async"
                />
                <span className="mp-film-shade" aria-hidden="true" />
                <span className="mp-film-play" aria-hidden="true">
                  <Play size={26} fill="currentColor" />
                </span>
                <span className="mp-film-label mp-mono">LIRE LE FILM</span>
              </button>
            )}
          </div>

          {filmError ? (
            <p role="status" className="mp-film-error">
              <CircleAlert size={15} aria-hidden="true" />
              Le film n'a pas pu être lu sur cet appareil.{" "}
              <a href={FILM} download>
                <Download size={14} aria-hidden="true" />
                Télécharger le fichier MP4
              </a>
            </p>
          ) : (
            <div className="mp-film-foot">
              <span className="mp-mono">1920 × 1080 · MP4 · AAC</span>
              <span className="mp-mono">SERVI PAR LA BOX</span>
            </div>
          )}
        </div>
      </section>

      <section id="mp-limites" className="mp-limits" aria-labelledby="mp-limites-titre">
        <div className="mp-shell mp-limits-grid">
          <div>
            <p className="mp-eyebrow mp-eyebrow--amber">
              <ShieldAlert size={14} aria-hidden="true" />
              Limites assumées
            </p>
            <h2 id="mp-limites-titre">Ce qu'elle ne fait pas.</h2>
            <p className="mp-limits-lead">
              Un produit honnête dit aussi ce qu'il refuse. Ces limites sont des choix, pas des
              oublis.
            </p>
          </div>
          <ul className="mp-limits-list">
            {LIMITS.map((limit) => (
              <li key={limit.title}>
                <span className="mp-limit-icon" aria-hidden="true">
                  <limit.icon size={17} />
                </span>
                <div>
                  <h3>{limit.title}</h3>
                  <p>{limit.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="mp-demarrer" className="mp-section">
        <div className="mp-shell">
          <SectionHead
            index="05"
            eyebrow="Démarrer"
            title="Trois étapes. Aucun compte public."
            lead="Le téléphone devient la télécommande ; le compte reste sur la box."
          />

          <ol className="mp-steps">
            {START.map((step, index) => (
              <li key={step.title}>
                <span className="mp-step-index" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="mp-step-icon" aria-hidden="true">
                  <step.icon size={18} />
                </span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
                {"code" in step && step.code ? (
                  <code className="mp-code">{step.code}</code>
                ) : null}
                {index === 2 ? (
                  <Link to="/connexion" className="mp-text-link">
                    Se connecter
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                ) : null}
              </li>
            ))}
          </ol>

          <div className="mp-final">
            <div>
              <span className="mp-mono">PRÊT À OUVRIR ?</span>
              <h2>Le cockpit est sur votre box.</h2>
              <p>
                Aucun serveur à louer, aucun compte à créer ici. Ouvrez la session locale et
                laissez la machine parler.
              </p>
            </div>
            <Link to={me ? "/" : "/connexion"} className="mp-button mp-button--primary">
              <DoorOpen size={17} aria-hidden="true" />
              {me ? "Ouvrir le cockpit" : "Ouvrir la session"}
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="mp-footer">
        <div className="mp-shell">
          <div className="mp-footer-top">
            <Link to="/" className="mp-brand">
              <img src="/assets/miles.svg" alt="" width={34} height={34} />
              <span>
                <strong>Miles Companion</strong>
                <small>Cockpit local</small>
              </span>
            </Link>
            <span className="mp-wordmark" aria-hidden="true">
              MILES
            </span>
          </div>
          <div className="mp-footer-bottom">
            <p>Miles Companion — Miles Box par Milescorp — site local, aucune ressource distante.</p>
            <nav aria-label="Pied de page">
              <Link to="/connexion">Connexion</Link>
              <a href="#mp-fiche">Fiche technique</a>
              <a href="#mp-hero">
                <ArrowLeft size={13} aria-hidden="true" className="mp-rotate-90" />
                Haut de page
              </a>
            </nav>
          </div>
        </div>
      </footer>
    </main>
  );
}
