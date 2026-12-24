import { useCallback, useEffect, useRef } from "react";

/**
 * Rideau MILES (phase A) : deux panneaux pleine hauteur portent chacun une
 * copie identique du mot ; chaque panneau masque ce qui dépasse de son bord.
 * Le mot est décalé pour que la fente centrale (50 %) traverse exactement le
 * milieu de la lettre L (boîte de la lettre mesurée dans la police réelle).
 * Les deux copies sont solidaires de leur panneau et sortent avec lui.
 *
 * Au repos : écran noir, mot seul, aucune ligne de construction visible ; un
 * halo bleu électrique très discret est concentré autour de la fente du L
 * (chaque panneau porte la moitié de l'ellipse, le mot reste au-dessus).
 * Pendant l'ouverture : un éclat central bleu (frange violette secondaire)
 * et un liseré sur la tranche des panneaux accompagnent la séparation, puis
 * disparaissent.
 */
function Word({
  wordRef,
  lRef,
}: {
  wordRef?: React.Ref<HTMLSpanElement>;
  lRef?: React.Ref<HTMLSpanElement>;
}) {
  return (
    <span className="mv-word" ref={wordRef} aria-hidden="true">
      <span>MI</span>
      <span ref={lRef}>L</span>
      <span>ES</span>
    </span>
  );
}

export function OpeningCurtain({
  ready,
  open,
  onOpened,
  onWordShown,
}: {
  /** La police est prête et la fente est alignée : le mot peut apparaître. */
  ready: boolean;
  /** Les panneaux s'ouvrent (une seule fois). */
  open: boolean;
  /** Appelé quand les panneaux ont réellement terminé leur sortie. */
  onOpened?: () => void;
  /** Appelé quand le mot est entièrement affiché (fin de `mv-word-in`). */
  onWordShown?: () => void;
}) {
  const curtainRef = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLSpanElement>(null);
  const lRef = useRef<HTMLSpanElement>(null);
  const openedRef = useRef(false);
  const shownRef = useRef(false);

  const markShown = useCallback(() => {
    if (shownRef.current) return;
    shownRef.current = true;
    onWordShown?.();
  }, [onWordShown]);

  const measure = useCallback(() => {
    const curtain = curtainRef.current;
    const word = wordRef.current;
    const letter = lRef.current;
    if (!curtain || !word || !letter) return;

    // La couche du mot est centrée dans la largeur du portail : la lettre L
    // doit être décalée pour que son centre (boîte de la lettre dans la
    // police réelle) tombe sur la fente à 50 %. On mesure l'écart entre le
    // centre de la lettre et celui du mot dans le repère de mise en page,
    // en retirant l'échelle éventuelle de l'animation d'apparition : la
    // translation horizontale (--mv-shift) s'annule dans cet écart, donc le
    // résultat reste exact même si la mesure a lieu pendant l'animation ou
    // après un rechargement de police.
    const wordBox = word.getBoundingClientRect();
    const letterRange = document.createRange();
    letterRange.selectNodeContents(letter);
    const letterBox = letterRange.getBoundingClientRect();
    if (wordBox.width === 0 || letterBox.width === 0) return;

    const layoutWidth = word.offsetWidth || wordBox.width;
    const scale = wordBox.width / layoutWidth || 1;
    const wordCenter = (wordBox.left + wordBox.right) / 2;
    const letterCenter = (letterBox.left + letterBox.right) / 2;
    const shift = -(letterCenter - wordCenter) / scale;
    curtain.style.setProperty("--mv-shift", `${shift.toFixed(2)}px`);
  }, []);

  useEffect(() => {
    measure();
    const curtain = curtainRef.current;
    const word = wordRef.current;
    if (!curtain) return undefined;

    const observer = new ResizeObserver(() => measure());
    observer.observe(curtain);
    if (word) observer.observe(word);

    // La police peut finir de charger après le premier rendu : on remesure.
    let cancelled = false;
    const onFontsDone = () => measure();
    if (typeof document !== "undefined" && document.fonts) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
      document.fonts.addEventListener("loadingdone", onFontsDone);
    }
    window.addEventListener("resize", measure);
    return () => {
      cancelled = true;
      observer.disconnect();
      window.removeEventListener("resize", measure);
      if (typeof document !== "undefined" && document.fonts) {
        document.fonts.removeEventListener("loadingdone", onFontsDone);
      }
    };
  }, [measure]);

  // Au moment où le mot devient visible (police chargée), on réaligne une
  // dernière fois la fente sur le centre du L avant le départ de l'animation.
  useEffect(() => {
    if (!ready) return undefined;
    measure();
    // En mouvement réduit, le mot est affiché immédiatement, sans animation
    // d'apparition : la tenue de 1 700 ms démarre dès qu'il est visible.
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      markShown();
    }
    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [ready, measure, markShown]);

  const handleAnimationEnd = (event: React.AnimationEvent<HTMLDivElement>) => {
    if (event.animationName === "mv-word-in") {
      markShown();
      return;
    }
    if (event.animationName !== "mv-panel-out-left") return;
    if (openedRef.current) return;
    openedRef.current = true;
    onOpened?.();
  };

  const className = ["mv-curtain", ready ? "is-ready" : "", open ? "is-open" : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={className}
      ref={curtainRef}
      aria-hidden="true"
      onAnimationEnd={handleAnimationEnd}
    >
      <div className="mv-panel mv-panel--left">
        <div className="mv-word-layer">
          <Word wordRef={wordRef} lRef={lRef} />
        </div>
      </div>
      <div className="mv-panel mv-panel--right">
        <div className="mv-word-layer">
          <Word />
        </div>
      </div>
      <div className="mv-seam" />
    </div>
  );
}
