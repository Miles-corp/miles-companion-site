import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Camera, ChevronLeft, ChevronRight, Maximize2, Sparkles, X } from "lucide-react";

interface Photo {
  id: string;
  kind: "real" | "studio";
  src: string;
  thumb: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
  tag: string;
}

const aimed = "(max-width: 760px) 92vw, 420px";

const REAL: Photo[] = [
  {
    id: "real-front",
    kind: "real",
    src: "/assets/img/real-front-960.webp",
    thumb: "/assets/img/real-front-480.webp",
    width: 690,
    height: 459,
    alt: "Photo réelle du prototype Miles Box : boîtier bleu imprimé en 3D vu de trois quarts face, monogramme MILES en relief sur le capot et grande ouverture rectangulaire sur l'avant.",
    caption: "Le prototype, vu de trois quarts face.",
    tag: "Photo réelle",
  },
  {
    id: "real-top",
    kind: "real",
    src: "/assets/img/real-top-960.webp",
    thumb: "/assets/img/real-top-480.webp",
    width: 652,
    height: 604,
    alt: "Photo réelle du capot bleu du prototype Miles Box vu de dessus : monogramme MILES en relief dans un cercle ouvert, deux fentes, un passage rond et une ouverture carrée.",
    caption: "Le capot, vu de dessus : le monogramme MILES, les fentes et les ouvertures.",
    tag: "Photo réelle",
  },
  {
    id: "real-angle",
    kind: "real",
    src: "/assets/img/real-angle-960.webp",
    thumb: "/assets/img/real-angle-480.webp",
    width: 698,
    height: 436,
    alt: "Photo réelle du prototype Miles Box vu de trois quarts dessus : capot bleu avec monogramme MILES, fentes et ouvertures, boîtier imprimé en 3D posé sur un tapis de bureau sombre.",
    caption: "Trois quarts, capot refermé.",
    tag: "Photo réelle",
  },
  {
    id: "real-open",
    kind: "real",
    src: "/assets/img/real-open-960.webp",
    thumb: "/assets/img/real-open-480.webp",
    width: 710,
    height: 412,
    alt: "Photo réelle du prototype Miles Box ouvert : la coque bleue creuse à gauche et le capot bleu avec monogramme MILES, deux fentes et ouverture carrée à droite.",
    caption: "Boîtier ouvert : la coque creuse et son capot.",
    tag: "Photo réelle",
  },
  {
    id: "real-lid",
    kind: "real",
    src: "/assets/img/real-lid-960.webp",
    thumb: "/assets/img/real-lid-480.webp",
    width: 690,
    height: 410,
    alt: "Photo réelle du boîtier bleu Miles Box vu de biais : capot imprimé en 3D avec monogramme MILES, fentes et ouvertures, sur un bureau.",
    caption: "Le capot de biais, avec les traces d'impression.",
    tag: "Photo réelle",
  },
  {
    id: "real-panels",
    kind: "real",
    src: "/assets/img/real-panels-960.webp",
    thumb: "/assets/img/real-panels-480.webp",
    width: 694,
    height: 388,
    alt: "Photo réelle de deux panneaux bleus imprimés en 3D posés côte à côte : une plaque pleine et un panneau percé d'une fente et d'un trou rond.",
    caption: "Deux panneaux imprimés à part.",
    tag: "Photo réelle",
  },
  {
    id: "real-edge",
    kind: "real",
    src: "/assets/img/real-edge-960.webp",
    thumb: "/assets/img/real-edge-480.webp",
    width: 688,
    height: 326,
    alt: "Photo réelle du prototype Miles Box vu de trois quarts face : capot bleu avec monogramme MILES et large ouverture sur la face avant.",
    caption: "Autre angle, même prototype.",
    tag: "Photo réelle",
  },
];

const STUDIO: Photo[] = [
  {
    id: "box-angle-studio",
    kind: "studio",
    src: "/assets/img/box-angle-studio-960.webp",
    thumb: "/assets/img/box-angle-studio-480.webp",
    width: 960,
    height: 595,
    alt: "Rendu studio du prototype Miles Box vu de trois quarts, capot refermé, sur fond sombre.",
    caption: "Rendu studio — trois quarts, capot refermé.",
    tag: "Rendu studio",
  },
  {
    id: "box-open-studio",
    kind: "studio",
    src: "/assets/img/box-open-studio-960.webp",
    thumb: "/assets/img/box-open-studio-480.webp",
    width: 960,
    height: 588,
    alt: "Rendu studio du prototype Miles Box ouvert sur la face avant, avec le monogramme MILES sur le capot.",
    caption: "Rendu studio — la face avant ouverte.",
    tag: "Rendu studio",
  },
  {
    id: "box-inside-studio",
    kind: "studio",
    src: "/assets/img/box-inside-studio-960.webp",
    thumb: "/assets/img/box-inside-studio-480.webp",
    width: 960,
    height: 595,
    alt: "Rendu studio du boîtier Miles Box vide posé à côté de son capot bleu, sur fond sombre.",
    caption: "Rendu studio — la coque et son capot.",
    tag: "Rendu studio",
  },
];

const ALL: Photo[] = [...REAL, ...STUDIO];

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

  function open(photo: Photo) {
    const index = ALL.findIndex((item) => item.id === photo.id);
    if (index >= 0) setActive(index);
  }

  function step(direction: -1 | 1) {
    setActive((current) => {
      if (current === null) return current;
      return (current + direction + ALL.length) % ALL.length;
    });
  }

  function tile(photo: Photo, index: number) {
    return (
      <motion.figure
        key={photo.id}
        className={`mp-photo-figure${photo.kind === "studio" ? " mp-photo-figure--studio" : ""}`}
        initial={reduceMotion ? false : { opacity: 0, y: 22 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{
          duration: 0.65,
          ease: [0.16, 1, 0.3, 1],
          delay: reduceMotion ? 0 : Math.min(index, 4) * 0.05,
        }}
      >
        <button
          type="button"
          className="mp-photo-tile"
          onClick={() => open(photo)}
          aria-label={`Agrandir ${photo.kind === "real" ? "la photo réelle" : "le rendu studio"} : ${photo.caption}`}
        >
          <img
            src={photo.src}
            srcSet={`${photo.thumb} 480w, ${photo.src} 960w`}
            sizes={aimed}
            width={photo.width}
            height={photo.height}
            alt={photo.alt}
            loading={index < 2 && photo.kind === "real" ? "eager" : "lazy"}
            decoding="async"
          />
          <span className="mp-photo-shade" aria-hidden="true" />
          <span className="mp-photo-tag">
            {photo.kind === "real" ? (
              <Camera size={12} aria-hidden="true" />
            ) : (
              <Sparkles size={12} aria-hidden="true" />
            )}
            {photo.tag}
          </span>
          <span className="mp-photo-cap">
            <span>{photo.caption}</span>
            <span className="mp-photo-zoom" aria-hidden="true">
              <Maximize2 size={15} />
            </span>
          </span>
        </button>
      </motion.figure>
    );
  }

  const current = active !== null ? ALL[active] : null;

  return (
    <>
      <div className="mp-gallery">
        <div className="mp-gallery-head">
          <p className="mp-gallery-label">
            <Camera size={14} aria-hidden="true" />
            Photos réelles — le prototype tel qu'il est
          </p>
          <p className="mp-gallery-note">
            Prises sur le bureau, sans mise en scène. Le boîtier est brut, imprimé en 3D.
          </p>
        </div>
        <div className="mp-gallery-grid">{REAL.map(tile)}</div>

        <div className="mp-studio-block">
          <div className="mp-gallery-head">
            <p className="mp-gallery-label">
              <Sparkles size={14} aria-hidden="true" />
              Rendus studio — la direction qu'on aimerait lui donner
            </p>
            <p className="mp-gallery-note">
              Images retouchées en studio à partir du prototype réel. Elles ne remplacent pas les
              photos ci-dessus.
            </p>
          </div>
          <div className="mp-studio-grid">{STUDIO.map(tile)}</div>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className="mp-lightbox"
        aria-label="Photo agrandie du prototype"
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
              <span className="mp-mono">
                {current.kind === "real" ? "Photo réelle" : "Rendu studio"} · prototype 01
              </span>
              <button
                ref={closeRef}
                type="button"
                className="mp-lightbox-close"
                onClick={() => setActive(null)}
                aria-label="Fermer la photo agrandie"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="mp-lightbox-media">
              <button
                type="button"
                className="mp-lightbox-nav mp-lightbox-nav--prev"
                onClick={() => step(-1)}
                aria-label="Photo précédente"
              >
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
              <img
                src={current.src}
                width={current.width}
                height={current.height}
                alt={current.alt}
              />
              <button
                type="button"
                className="mp-lightbox-nav mp-lightbox-nav--next"
                onClick={() => step(1)}
                aria-label="Photo suivante"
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
