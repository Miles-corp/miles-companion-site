import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";

interface View {
  id: string;
  src: string;
  thumb: string;
  large: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
}

const aimed = "(max-width: 760px) 92vw, 640px";

const VIEWS: View[] = [
  {
    id: "box-hero-light",
    src: "/assets/img/box-hero-light-960.webp",
    thumb: "/assets/img/box-hero-light-480.webp",
    large: "/assets/img/box-hero-light-1600.webp",
    width: 960,
    height: 640,
    alt: "Le boîtier bleu Miles Box vu de trois quarts, capot fermé, avec le monogramme MILES en relief et la large ouverture sur la face avant.",
    caption: "Trois quarts, capot fermé.",
  },
  {
    id: "box-detail-light",
    src: "/assets/img/box-detail-light-960.webp",
    thumb: "/assets/img/box-detail-light-480.webp",
    large: "/assets/img/box-detail-light-1600.webp",
    width: 960,
    height: 640,
    alt: "Le capot bleu du boîtier Miles Box vu de dessus : monogramme MILES en relief dans un cercle ouvert, deux fentes, un passage rond et une ouverture carrée.",
    caption: "Le capot et son monogramme.",
  },
  {
    id: "box-inside-light",
    src: "/assets/img/box-inside-light-960.webp",
    thumb: "/assets/img/box-inside-light-480.webp",
    large: "/assets/img/box-inside-light-1600.webp",
    width: 960,
    height: 640,
    alt: "La coque bleue creuse du boîtier Miles Box posée à côté de son capot bleu avec le monogramme MILES.",
    caption: "La coque et son capot.",
  },
];

export function PrototypeGallery() {
  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (active !== null && !dialog.open) {
      dialog.showModal();
      closeRef.current?.focus();
    } else if (active === null && dialog.open) {
      dialog.close();
    }
  }, [active]);

  useEffect(() => {
    if (active === null) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active]);

  function step(direction: -1 | 1) {
    setActive((current) => {
      if (current === null) return current;
      return (current + direction + VIEWS.length) % VIEWS.length;
    });
  }

  const current = active !== null ? VIEWS[active] : null;

  return (
    <>
      <div id="prototype" className="mp-gallery">
        <div className="mp-gallery-grid">
          {VIEWS.map((view, index) => (
            <motion.figure
              key={view.id}
              className="mp-photo-figure"
              initial={reduceMotion ? false : { opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.12 }}
              transition={{
                duration: 0.65,
                ease: [0.16, 1, 0.3, 1],
                delay: reduceMotion ? 0 : index * 0.06,
              }}
            >
              <button
                type="button"
                className="mp-photo-tile"
                onClick={() => setActive(index)}
                aria-label={`Agrandir l'image : ${view.caption}`}
              >
                <img
                  src={view.src}
                  srcSet={`${view.thumb} 480w, ${view.src} 960w, ${view.large} 1600w`}
                  sizes={aimed}
                  width={view.width}
                  height={view.height}
                  alt={view.alt}
                  loading={index === 0 ? "eager" : "lazy"}
                  decoding="async"
                />
                <span className="mp-photo-zoom" aria-hidden="true">
                  <Maximize2 size={16} />
                </span>
              </button>
              <figcaption className="mp-photo-cap">{view.caption}</figcaption>
            </motion.figure>
          ))}
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className="mp-lightbox"
        aria-label="Image agrandie du boîtier Miles Box"
        onClose={() => setActive(null)}
        onClick={(event) => {
          if (event.target === dialogRef.current) setActive(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") step(1);
          if (event.key === "ArrowLeft") step(-1);
        }}
      >
        {current ? (
          <div className="mp-lightbox-inner">
            <div className="mp-lightbox-bar">
              <span className="mp-lightbox-label">Miles Box · prototype 01</span>
              <button
                ref={closeRef}
                type="button"
                className="mp-lightbox-close"
                onClick={() => setActive(null)}
                aria-label="Fermer l'image agrandie"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="mp-lightbox-media">
              <button
                type="button"
                className="mp-lightbox-nav mp-lightbox-nav--prev"
                onClick={() => step(-1)}
                aria-label="Image précédente"
              >
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
              <img
                src={current.large}
                width={current.width}
                height={current.height}
                alt={current.alt}
              />
              <button
                type="button"
                className="mp-lightbox-nav mp-lightbox-nav--next"
                onClick={() => step(1)}
                aria-label="Image suivante"
              >
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            </div>
            <p className="mp-lightbox-caption">{current.caption}</p>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
