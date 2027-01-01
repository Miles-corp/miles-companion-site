import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowRight, ChevronRight, ShieldCheck } from "lucide-react";
import { PublicFooter, PublicHeader } from "../components/PublicChrome";
import { applySeo, siteBase } from "../lib/seo";
import "./presentation.css";
import "./systeme.css";

const SYSTEM_TITLE = "Le système MILES - Sous le boîtier";
const SYSTEM_DESCRIPTION =
  "Comment fonctionne MILES à l'intérieur : Companion, cœur MILES, IA locale, mémoire, outils et appareils. Une présentation claire de l'architecture, des données et des limites.";

const ESSENTIAL = [
  {
    number: "01",
    title: "Tout part de la box",
    text: "Le site public ne demande aucun compte. Le contrôle, la mémoire et les réglages vivent sur votre machine.",
  },
  {
    number: "02",
    title: "Une seule identité",
    text: "Quel que soit le moteur derrière, MILES garde la même voix, les mêmes permissions et les mêmes refus.",
  },
  {
    number: "03",
    title: "Le cloud reste optionnel",
    text: "Par défaut, un modèle local répond. Une IA distante ajoutée par l'admin ne doit recevoir que la tâche nécessaire.",
  },
] as const;

const FLOW = [
  {
    title: "Vous écrivez",
    text: "Dans Miles Companion, sur la box ou via un accès privé. Le navigateur ne voit jamais vos clés.",
  },
  {
    title: "MILES encadre",
    text: "Identité MILES, permissions du compte, extraits de mémoire autorisés : le cadre est posé avant le modèle.",
  },
  {
    title: "Le modèle répond",
    text: "IA locale Ollama sur la box par défaut. Si un fournisseur distant est activé, il reçoit le même contrat d'identité.",
  },
  {
    title: "Les outils agissent",
    text: "Mémoire, routines, fichiers ou appareils : MILES vérifie le droit, exécute localement, puis journalise sans secret.",
  },
  {
    title: "Vous lisez la réponse",
    text: "Ce qui a été fait, ce qui a échoué, ce qui reste incertain : MILES le dit aussi clairement.",
  },
] as const;

const LAYERS = [
  {
    number: "01",
    kicker: "Interface",
    title: "Miles Companion",
    text: "Le site local de contrôle : conversation, comptes admin et utilisateur, mémoire, réglages, état de la box. Deux administrateurs au maximum, des utilisateurs séparés.",
    chips: ["site local", "comptes locaux", "sans compte public"],
  },
  {
    number: "02",
    kicker: "Cerveau",
    title: "Le cœur MILES",
    text: "L'identité, les permissions, les routines, les missions et la mémoire. C'est lui qui encadre ce qui peut sortir et ce qui reste sur la box.",
    chips: ["identité MILES", "permissions", "mémoire locale"],
  },
  {
    number: "03",
    kicker: "Moteurs",
    title: "IA locale d'abord",
    text: "Ollama fait tourner un modèle compact sur la box : qwen2.5:3b. Des fournisseurs distants peuvent être ajoutés par l'administrateur ; MILES les présente sous la même identité.",
    chips: ["qwen2.5:3b", "Ollama", "cloud optionnel"],
  },
  {
    number: "04",
    kicker: "Matériel & système",
    title: "Debian, ESP32 et mises à jour",
    text: "Debian avec mises à jour A/B, services MILES, helper Wi-Fi, capteurs et LED via ESP32. La maison connectée (Roomba, etc.) se prépare côté box.",
    chips: ["A/B", "Wi-Fi", "ESP32", "maison connectée — en cours"],
  },
] as const;

const STAYS_LOCAL = [
  "Mémoire et historique de conversation",
  "Fichiers, missions et journaux",
  "Clés API et jetons d'appareils",
  "Identifiants Wi-Fi et appareils",
  "Comptes et mots de passe (hachés)",
] as const;

const NEVER_CLOUD = [
  "Mémoire brute ou historique complet",
  "Fichiers système, .env, clés et jetons",
  "Identifiants et adresses de vos appareils",
  "Autres comptes ou journaux internes",
] as const;

const STATUS = [
  {
    label: "En place",
    tone: "ok",
    items: [
      "Prototype conversationnel avec mémoire",
      "IA locale Ollama (qwen2.5:3b) sur la box",
      "Miles Companion local : comptes, réglages, mises à jour",
      "Mises à jour A/B de la box",
    ],
  },
  {
    label: "En cours",
    tone: "wip",
    items: [
      "Frontière de confiance cloud et tests anti-fuite",
      "Automatisation de la maison connectée (Roomba…)",
      "Voix complète et caméra privée opt-in",
    ],
  },
  {
    label: "Pas encore",
    tone: "next",
    items: [
      "Box en vente ou boutique en ligne",
      "Cloud payant et application mobile finalisée",
      "Actions sur l'ordinateur annoncées pour une prochaine mise à jour",
    ],
  },
] as const;

const FAQ = [
  {
    q: "Est-ce que MILES marche sans Internet ?",
    a: "Le cœur local, la conversation et la mémoire fonctionnent sur la box sans serveur distant. Internet reste nécessaire pour les mises à jour, l'installation et, si vous l'activez, un fournisseur cloud.",
  },
  {
    q: "Puis-je utiliser MILES sans rien connecter ?",
    a: "Oui. L'IA locale et Companion fonctionnent sans compte cloud. Les fournisseurs distants sont optionnels et configurés par l'administrateur.",
  },
  {
    q: "Le site public stocke-t-il mes données ?",
    a: "Le site public ne demande ni compte ni mot de passe. Pour les cartes de soutien, l'e-mail sert à vérifier l'avis et seule son empreinte est conservée. Les données de l'assistant, elles, restent sur la box.",
  },
  {
    q: "Combien de personnes peuvent administrer la box ?",
    a: "Deux administrateurs au maximum, plus des comptes utilisateurs séparés. Les clés et les réglages réseau restent réservés à l'administrateur.",
  },
] as const;

/** Révélation légère au scroll (IntersectionObserver, aucune dépendance lourde). */
function useSystemeReveal(): void {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".mp--systeme");
    if (!root) return undefined;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-sys-reveal]"));
    if (!nodes.length) return undefined;
    const reduced =
      document.documentElement.dataset.motion === "reduce" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !("IntersectionObserver" in window)) return undefined;
    // Le CSS ne masque que sous [data-sys-motion="on"] : sans JS ou si
    // l'observateur échoue, tout le contenu reste visible.
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) node.classList.add("is-visible");
    }
    root.dataset.sysMotion = "on";
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    nodes
      .filter((node) => !node.classList.contains("is-visible"))
      .forEach((node) => observer.observe(node));
    return () => {
      observer.disconnect();
      delete root.dataset.sysMotion;
    };
  }, []);
}

export function SystemePage() {
  useSystemeReveal();

  useEffect(() => {
    document.body.classList.add("mp-system-page");
    const base = siteBase();
    applySeo({
      title: SYSTEM_TITLE,
      description: SYSTEM_DESCRIPTION,
      canonical: `${base}/systeme`,
    });
    const theme = document.querySelector('meta[name="theme-color"]');
    const previous = theme?.getAttribute("content") ?? null;
    theme?.setAttribute("content", "#04100d");
    return () => {
      document.body.classList.remove("mp-system-page");
      if (theme && previous !== null) theme.setAttribute("content", previous);
    };
  }, []);

  return (
    <main id="mp-contenu" className="mp mp--systeme mp-film">
      <a className="mp-skip" href="#sys-hero">
        Aller au contenu
      </a>
      <PublicHeader variant="system" soundtrack={false} />

      <section id="sys-hero" className="mp-sys-hero" aria-labelledby="sys-hero-title">
        <div className="mp-sys-hero-atmosphere" aria-hidden="true">
          <span className="mp-sys-orb mp-sys-orb--a" />
          <span className="mp-sys-orb mp-sys-orb--b" />
          <span className="mp-sys-grid" />
          <span className="mp-sys-grain" />
        </div>
        <div className="mp-wrap mp-sys-hero-grid">
          <div className="mp-sys-hero-copy">
            <p className="mp-eyebrow">Le système MILES</p>
            <h1 id="sys-hero-title">
              Sous le boîtier, <span>un système qui reste chez vous.</span>
            </h1>
            <p className="mp-lead">
              MILES n'est pas seulement un dialogue : c'est une chaîne complète qui tourne sur la
              box. Companion vous reçoit, le cœur MILES encadre, le modèle local répond, les
              outils agissent — avec les mêmes limites pour chaque IA.
            </p>
            <ul className="mp-sys-facts" aria-label="Repères clés">
              <li>IA locale par défaut</li>
              <li>2 administrateurs max</li>
              <li>Aucun compte public</li>
              <li>Données sur la box</li>
            </ul>
            <div className="mp-actions mp-actions--start">
              <a className="mp-button mp-button--primary" href="#sys-parcours">
                Suivre une demande
                <ArrowDown size={16} aria-hidden="true" />
              </a>
              <Link className="mp-button mp-button--secondary" to="/#miles-box">
                Voir la Miles Box
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="mp-sys-board" role="group" aria-label="Vue logique du système MILES">
            <div className="mp-sys-board-head">
              <span>MILES BOX</span>
              <span className="mp-sys-board-status">vue logique</span>
            </div>
            <div className="mp-sys-board-stack">
              <div className="mp-sys-board-layer">
                <span className="mp-sys-board-num">01</span>
                <div>
                  <strong>Companion</strong>
                  <span>interface locale · comptes · réglages</span>
                </div>
                <i className="mp-sys-led" aria-hidden="true" />
              </div>
              <div className="mp-sys-board-link" aria-hidden="true">
                <span />
              </div>
              <div className="mp-sys-board-layer">
                <span className="mp-sys-board-num">02</span>
                <div>
                  <strong>Cœur MILES</strong>
                  <span>identité · permissions · mémoire</span>
                </div>
                <i className="mp-sys-led mp-sys-led--amber" aria-hidden="true" />
              </div>
              <div className="mp-sys-board-link" aria-hidden="true">
                <span />
              </div>
              <div className="mp-sys-board-layer">
                <span className="mp-sys-board-num">03</span>
                <div>
                  <strong>Moteur local</strong>
                  <span>Ollama · qwen2.5:3b · cloud en option</span>
                </div>
                <i className="mp-sys-led" aria-hidden="true" />
              </div>
              <div className="mp-sys-board-link" aria-hidden="true">
                <span />
              </div>
              <div className="mp-sys-board-layer">
                <span className="mp-sys-board-num">04</span>
                <div>
                  <strong>Matériel & système</strong>
                  <span>Debian A/B · Wi-Fi · ESP32 · capteurs</span>
                </div>
                <i className="mp-sys-led mp-sys-led--amber" aria-hidden="true" />
              </div>
            </div>
            <p className="mp-sys-board-note">Schéma fonctionnel simplifié — pas un plan de câblage.</p>
          </div>
        </div>
      </section>

      <section id="sys-essentiel" className="mp-sys-section" aria-labelledby="sys-essentiel-title">
        <div className="mp-wrap">
          <header className="mp-sys-head" data-sys-reveal>
            <p className="mp-eyebrow">En 30 secondes</p>
            <h2 id="sys-essentiel-title">Trois repères, puis le détail.</h2>
          </header>
          <div className="mp-sys-essential">
            {ESSENTIAL.map((item) => (
              <article className="mp-sys-essential-card" key={item.number} data-sys-reveal>
                <span className="mp-sys-num">{item.number}</span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        id="sys-parcours"
        className="mp-sys-section mp-sys-section--alt"
        aria-labelledby="sys-parcours-title"
      >
        <div className="mp-wrap">
          <header className="mp-sys-head" data-sys-reveal>
            <p className="mp-eyebrow">Le trajet d'une demande</p>
            <h2 id="sys-parcours-title">De votre message à la réponse.</h2>
            <p>
              Cinq étapes, toujours dans le même ordre. Le détail technique reste replié pour ne
              pas ralentir la lecture.
            </p>
          </header>
          <ol className="mp-sys-flow">
            {FLOW.map((step, index) => (
              <li className="mp-sys-flow-step" key={step.title} data-sys-reveal>
                <span className="mp-sys-flow-index">{String(index + 1).padStart(2, "0")}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          <details className="mp-sys-more" data-sys-reveal>
            <summary>Approfondir : ce que le cœur MILES garde en main</summary>
            <ul>
              <li>
                Les clés API restent dans le coffre de la box ; le navigateur n'y a jamais accès.
              </li>
              <li>
                Les actions sensibles demandent une autorisation ; les outils refusent par défaut
                ce qui n'est pas accordé.
              </li>
              <li>
                La conversation, la mémoire et les missions sont conservées localement et peuvent
                être effacées depuis Companion.
              </li>
            </ul>
          </details>
        </div>
      </section>

      <section id="sys-box" className="mp-sys-section" aria-labelledby="sys-box-title">
        <div className="mp-wrap">
          <header className="mp-sys-head" data-sys-reveal>
            <p className="mp-eyebrow">À l'intérieur</p>
            <h2 id="sys-box-title">Quatre couches, une seule machine.</h2>
          </header>
          <div className="mp-sys-layers">
            {LAYERS.map((layer) => (
              <article className="mp-sys-layer" key={layer.number} data-sys-reveal>
                <div className="mp-sys-layer-top">
                  <span className="mp-sys-num">{layer.number}</span>
                  <span className="mp-sys-layer-kicker">{layer.kicker}</span>
                </div>
                <h3>{layer.title}</h3>
                <p>{layer.text}</p>
                <ul className="mp-sys-chips" aria-label={`Points clés : ${layer.title}`}>
                  {layer.chips.map((chip) => (
                    <li key={chip}>{chip}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        id="sys-confiance"
        className="mp-sys-section mp-sys-section--alt"
        aria-labelledby="sys-confiance-title"
      >
        <div className="mp-wrap">
          <div className="mp-sys-trust" data-sys-reveal>
            <header className="mp-sys-head mp-sys-head--trust">
              <p className="mp-eyebrow">Frontière de confiance</p>
              <h2 id="sys-confiance-title">Ce qui reste sur la box, ce qui peut sortir.</h2>
              <p>
                Le principe est simple : MILES Core manipule vos données et vos appareils. Un
                modèle distant, s'il est activé, ne reçoit que le strict nécessaire pour répondre.
              </p>
            </header>
            <div className="mp-sys-trust-grid">
              <div className="mp-sys-trust-card">
                <h3>
                  <ShieldCheck size={18} aria-hidden="true" />
                  Reste sur la box
                </h3>
                <ul>
                  {STAYS_LOCAL.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="mp-sys-trust-card mp-sys-trust-card--warn">
                <h3>
                  <ShieldCheck size={18} aria-hidden="true" />
                  Ne part jamais à une IA cloud
                </h3>
                <ul>
                  {NEVER_CLOUD.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="mp-sys-trust-note">
              <span className="mp-sys-pill mp-sys-pill--wip">En cours</span>
              La passerelle d'outils et les tests anti-fuite sont déployés progressivement :
              aucune IA distante ne doit pouvoir lire la mémoire brute, les fichiers, les clés ou
              les identifiants d'appareils.
            </p>
          </div>
        </div>
      </section>

      <section id="sys-etat" className="mp-sys-section" aria-labelledby="sys-etat-title">
        <div className="mp-wrap">
          <header className="mp-sys-head" data-sys-reveal>
            <p className="mp-eyebrow">État réel</p>
            <h2 id="sys-etat-title">Ce qui tourne aujourd'hui, ce qui vient.</h2>
          </header>
          <div className="mp-sys-status">
            {STATUS.map((group) => (
              <article className="mp-sys-status-col" key={group.label} data-sys-reveal>
                <h3>
                  <span className={`mp-sys-pill mp-sys-pill--${group.tone}`}>{group.label}</span>
                </h3>
                <ul>
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <p className="mp-sys-updated" data-sys-reveal>
            Page mise à jour en janvier 2027 — nous préférons dire ce qui existe vraiment plutôt
            que ce qui est prévu.
          </p>
        </div>
      </section>

      <section
        id="sys-faq"
        className="mp-sys-section mp-sys-section--alt"
        aria-labelledby="sys-faq-title"
      >
        <div className="mp-wrap mp-sys-faq-wrap">
          <header className="mp-sys-head" data-sys-reveal>
            <p className="mp-eyebrow">Questions fréquentes</p>
            <h2 id="sys-faq-title">Les réponses courtes.</h2>
          </header>
          <div className="mp-sys-faq" data-sys-reveal>
            {FAQ.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
          <div className="mp-sys-cta" data-sys-reveal>
            <div>
              <p className="mp-eyebrow">Continuer</p>
              <h2>Revoir le récit ou découvrir la box.</h2>
            </div>
            <div className="mp-actions mp-actions--start">
              <Link className="mp-button mp-button--primary" to="/#recit">
                Le récit
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link className="mp-button mp-button--secondary" to="/#miles-box">
                La Miles Box
              </Link>
              <Link className="mp-button mp-button--secondary" to="/soutenir">
                Soutenir le projet
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
