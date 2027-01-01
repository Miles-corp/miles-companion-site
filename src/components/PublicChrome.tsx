import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, Clapperboard, Code2, Share2 } from "lucide-react";
import { CONTACT_EMAIL, PAGE_TITLE, PUBLIC_REPO } from "../content/presentation";
import { Soundtrack } from "./cinematic/Soundtrack";
import StarBorder from "./fx/StarBorder/StarBorder";
import { MOTION_STORAGE_KEY } from "../lib/motionOverride";
import { ControlBoxButton } from "./ControlBoxButton";
import { SUPPORT_COPY } from "../content/support";

/** En-tête translucide commun aux pages publiques. */
export function PublicHeader({
  variant,
  soundtrack = true,
}: {
  variant: "home" | "support" | "card" | "partners" | "system";
  /** Monter la bande-son opt-in (désactivée sur les pages techniques). */
  soundtrack?: boolean;
}) {
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const isSupport = variant === "support";
  const isCard = variant === "card";
  const isPartners = variant === "partners";
  const isSystem = variant === "system";

  // En-tête densifié au défilement + barre de progression de lecture
  // (une seule lecture par image, écriture directe de la variable CSS).
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      setScrolled(window.scrollY > 8);
      const header = headerRef.current;
      if (!header) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      header.style.setProperty("--mp-scroll-progress", progress.toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <header className={`mp-top${scrolled ? " is-scrolled" : ""}`} ref={headerRef}>
      <div className="mp-top-inner">
        <Link className="mp-brand" to="/" aria-label="MILES, accueil">
          <img src="/assets/miles-logo-64.png" alt="" width={40} height={40} />
          <span>MILES</span>
        </Link>
        <nav className="mp-nav" aria-label="Navigation principale">
          <Link className="mp-nav-home" to="/#recit">Le récit</Link>
          <Link className="mp-nav-home" to="/#miles-box">La Miles Box</Link>
          <Link
            to="/systeme"
            className={isSystem ? "is-current mp-nav-system" : "mp-nav-system"}
            aria-current={isSystem ? "page" : undefined}
          >
            Le système
          </Link>
          <Link
            to="/soutenir"
            className={isSupport ? "is-current mp-nav-support" : "mp-nav-support"}
            aria-current={isSupport ? "page" : undefined}
          >
            Nous soutenir
          </Link>
          <Link
            to="/carte"
            className={isCard ? "is-current mp-nav-card" : "mp-nav-card"}
            aria-current={isCard ? "page" : undefined}
          >
            Ma carte
          </Link>
          <Link
            to="/partenaires"
            className={isPartners ? "is-current mp-nav-partners" : "mp-nav-partners"}
            aria-current={isPartners ? "page" : undefined}
          >
            Partenaires
          </Link>
        </nav>
        <div className="mp-top-actions">
          <MotionToggle />
          {soundtrack ? <Soundtrack /> : null}
          <ControlBoxButton className="mp-button mp-button--primary mp-top-cta" label="Contrôler la box" />
        </div>
      </div>
      <span className="mp-top-progress" aria-hidden="true" />
    </header>
  );
}


/** Bouton manuel « Animations » : bascule plein mouvement / mouvement réduit. */
function MotionToggle() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    // Reflète la préférence effective (système ou choix manuel), pas seulement
    // le localStorage : sinon le bouton annonce « réduire » alors que le
    // système a déjà réduit les animations.
    setReduced(document.documentElement.dataset.motion === "reduce");
  }, []);

  const toggle = () => {
    const next = !reduced;
    try {
      window.localStorage.setItem(MOTION_STORAGE_KEY, next ? "reduce" : "full");
    } catch {
      /* stockage indisponible : le rechargement appliquera le défaut */
    }
    document.documentElement.dataset.motion = next ? "reduce" : "full";
    window.location.reload();
  };

  return (
    <button
      type="button"
      className="mp-sound-toggle mp-motion-toggle"
      aria-pressed={!reduced}
      aria-label={reduced ? "Activer les animations" : "Réduire les animations"}
      title={reduced ? "Activer les animations" : "Réduire les animations"}
      onClick={toggle}
    >
      <Clapperboard size={15} aria-hidden="true" />
      <span className="mp-sound-label">Animations</span>
      <span className="mp-sound-dot" aria-hidden="true" data-on={reduced ? "false" : "true"} />
    </button>
  );
}

/** Pied de page commun : liens utiles, mention prototype, aucun traceur. */
export function PublicFooter() {
  return (
    <footer className="mp-footer">
      <div className="mp-wrap mp-footer-inner">
        <div className="mp-footer-brand">
          <img src="/assets/miles-logo-64.png" alt="" width={38} height={38} />
          <div>
            <strong>MILES</strong>
            <span>par Milescorp</span>
          </div>
        </div>
        <nav className="mp-footer-links" aria-label="Liens de pied de page">
          <Link className="mp-nav-home" to="/#recit">Le récit</Link>
          <Link className="mp-nav-home" to="/#miles-box">La Miles Box</Link>
          <Link to="/systeme">Le système MILES</Link>
          <Link className="mp-nav-home" to="/#participer">Soutenir &amp; participer</Link>
          <Link to="/soutenir">Nous soutenir</Link>
          <Link to="/carte">Ma carte de soutien</Link>
          <Link to="/partenaires">Partenaires</Link>
          <a href="/confidentialite">Confidentialité</a>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          <a href={PUBLIC_REPO} target="_blank" rel="noopener noreferrer">
            Code du site
            <Code2 size={12} aria-hidden="true" />
          </a>
          <a href="#mp-hero">
            Haut de page
            <ArrowUp size={12} aria-hidden="true" />
          </a>
        </nav>
        <p className="mp-footer-note">{SUPPORT_COPY.footerNote}</p>
      </div>
    </footer>
  );
}

/**
 * Partage honnête : feuille de partage native si le navigateur la propose,
 * sinon copie du lien avec confirmation visible. Aucun compteur, aucun réseau
 * social, aucun service tiers.
 */
export function ShareButton({ className }: { className?: string }) {
  const [status, setStatus] = useState("");

  const share = useCallback(async () => {
    const url = new URL(window.location.href);
    url.hash = "";
    url.search = "";
    const data = {
      title: PAGE_TITLE,
      text: "MILES — Deux idées. Une ambition commune.",
      url: url.href,
    };
    if (typeof navigator.share === "function") {
      try {
        await navigator.share(data);
        setStatus("Partage ouvert.");
        return;
      } catch (error) {
        if ((error as DOMException | undefined)?.name === "AbortError") {
          setStatus("");
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(url.href);
      setStatus("Lien copié dans le presse-papiers.");
    } catch {
      setStatus(`Copiez ce lien : ${url.href}`);
    }
  }, []);

  return (
    <span className={`mp-share${className ? ` ${className}` : ""}`}>
      <StarBorder
        as="button"
        type="button"
        color="#00d1ff"
        trailColor="#c084fc"
        backgroundColor="rgba(8,20,34,0.82)"
        textColor="#f4f2ec"
        borderColor="rgba(0,209,255,0.3)"
        radius={999}
        thickness={1}
        duration={6}
        trailLength={0.3}
        stars={2}
        glow={0.6}
        hover="lap"
        clickPulse
        theme="dark"
        className="mp-button mp-button--secondary mp-star-share"
        style={{ height: 58, padding: "0 30px", fontSize: 17, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 10 }}
        onClick={share}
      >
        <Share2 size={20} aria-hidden="true" />
        Partager le projet
      </StarBorder>
      <span className="mp-share-status" role="status" aria-live="polite">
        {status}
      </span>
    </span>
  );
}
