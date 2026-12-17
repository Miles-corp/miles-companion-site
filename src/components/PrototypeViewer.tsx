import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Maximize2, MousePointer2, X } from "lucide-react";

type ViewId = "top" | "open" | "inside";

interface Marker {
  x: number;
  y: number;
  label: string;
}

interface Feature {
  id: string;
  number: string;
  title: string;
  body: string;
  markers: Marker[];
}

interface BoxView {
  id: ViewId;
  tab: string;
  kicker: string;
  title: string;
  src: string;
  srcSet: string;
  width: number;
  height: number;
  alt: string;
  description: string;
  points: string[];
}

const FEATURES: Feature[] = [
  {
    id: "logo",
    number: "01",
    title: "Le monogramme",
    body: "Un M en relief dans un arc ouvert, avec son point. Le logo est imprimé directement dans le capot, sans étiquette collée.",
    markers: [{ x: 50.1, y: 47.4, label: "Monogramme MILES en relief" }],
  },
  {
    id: "slots",
    number: "02",
    title: "Les deux fentes",
    body: "Deux fentes allongées, de part et d'autre du logo. Elles font partie du dessin du capot et laissent voir l'intérieur.",
    markers: [
      { x: 33.5, y: 51.1, label: "Fente de gauche" },
      { x: 66, y: 51.1, label: "Fente de droite" },
    ],
  },
  {
    id: "hole",
    number: "03",
    title: "Le passage rond",
    body: "Un passage circulaire au-dessus du logo. Sur ce prototype, c'est un simple percement : sa fonction finale n'est pas encore arrêtée.",
    markers: [{ x: 50.2, y: 25, label: "Passage circulaire" }],
  },
  {
    id: "square",
    number: "04",
    title: "L'ouverture carrée",
    body: "Une ouverture carrée sous le logo. Elle aussi reste à définir. C'est ce genre de détail qui montre qu'on est encore en train de chercher.",
    markers: [{ x: 50.1, y: 74.9, label: "Ouverture carrée" }],
  },
];

const VIEWS: BoxView[] = [
  {
    id: "top",
    tab: "Le capot",
    kicker: "Vue de dessus",
    title: "Le capot, à plat.",
    src: "/assets/img/box-top-studio-960.webp",
    srcSet: "/assets/img/box-top-studio-480.webp 480w, /assets/img/box-top-studio-960.webp 960w",
    width: 960,
    height: 619,
    alt: "Visuel retouché du capot bleu du prototype Miles Box : monogramme MILES en relief, deux fentes, un passage rond et une ouverture carrée.",
    description:
      "Le capot vu du dessus. Touchez les repères pour voir ce qu'il y a sous le doigt.",
    points: [],
  },
  {
    id: "open",
    tab: "La façade",
    kicker: "Vue de face",
    title: "Une grande ouverture.",
    src: "/assets/img/box-open-studio-960.webp",
    srcSet: "/assets/img/box-open-studio-480.webp 480w, /assets/img/box-open-studio-960.webp 960w",
    width: 960,
    height: 588,
    alt: "Visuel retouché du prototype Miles Box ouvert sur la face avant, avec le monogramme MILES sur le capot.",
    description:
      "La face avant est largement ouverte sur toute la largeur. Le boîtier n'a pas encore de façade rapportée.",
    points: ["Boîtier imprimé en 3D", "Capot posé sur le dessus", "Prototype non finalisé"],
  },
  {
    id: "inside",
    tab: "L'intérieur",
    kicker: "Boîtier ouvert",
    title: "Encore vide.",
    src: "/assets/img/box-inside-studio-960.webp",
    srcSet: "/assets/img/box-inside-studio-480.webp 480w, /assets/img/box-inside-studio-960.webp 960w",
    width: 960,
    height: 595,
    alt: "Visuel retouché du boîtier Miles Box vide posé à côté de son capot bleu, sur fond sombre.",
    description:
      "Le boîtier et son capot, posés côte à côte. À ce stade, il n'y a ni électronique ni finitions : c'est une coque d'étude.",
    points: ["Coque creuse", "Capot amovible", "Électronique à venir"],
  },
];

const OTHER_VIEWS = [
  {
    src: "/assets/img/box-angle-studio-960.webp",
    srcSet: "/assets/img/box-angle-studio-480.webp 480w, /assets/img/box-angle-studio-960.webp 960w",
    width: 960,
    height: 595,
    alt: "Visuel retouché du prototype Miles Box vu de trois quarts, capot refermé, sur fond sombre.",
    caption: "Trois quarts — le capot refermé.",
  },
  {
    src: "/assets/img/box-front-studio-960.webp",
    srcSet: "/assets/img/box-front-studio-480.webp 480w, /assets/img/box-front-studio-960.webp 960w",
    width: 960,
    height: 588,
    alt: "Visuel retouché du prototype Miles Box vu de face : boîtier bleu imprimé en 3D.",
    caption: "Face — le boîtier bleu et ses finitions.",
  },
];

const EASE = [0.16, 1, 0.3, 1] as const;

export function PrototypeViewer() {
  const reduceMotion = useReducedMotion();
  const [view, setView] = useState<ViewId>("top");
  const [featureIndex, setFeatureIndex] = useState(0);
  const [modal, setModal] = useState<ViewId | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const current = VIEWS.find((item) => item.id === view) ?? VIEWS[0];
  const activeFeature = FEATURES[featureIndex];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modal && !dialog.open) {
      dialog.showModal();
    } else if (!modal && dialog.open) {
      dialog.close();
    }
  }, [modal]);

  useEffect(() => {
    if (!modal) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [modal]);

  function stepModal(direction: -1 | 1) {
    const index = VIEWS.findIndex((item) => item.id === modal);
    if (index < 0) return;
    const next = VIEWS[(index + direction + VIEWS.length) % VIEWS.length];
    setModal(next.id);
  }

  const modalView = VIEWS.find((item) => item.id === modal) ?? null;

  return (
    <>
      <div className="mp-viewer">
        <div className="mp-viewer-stage">
          <div className="mp-viewer-topline">
            <span className="mp-chip mp-chip--dark">Visuel retouché · prototype 01</span>
            <button
              type="button"
              className="mp-icon-btn"
              onClick={() => setModal(view)}
              aria-label="Agrandir le visuel"
            >
              <Maximize2 size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="mp-viewer-canvas">
            <AnimatePresence mode="wait" initial={false}>
              <motion.figure
                key={current.id}
                className="mp-viewer-figure"
                initial={reduceMotion ? false : { opacity: 0, scale: 1.015 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduceMotion ? undefined : { opacity: 0, scale: 0.99 }}
                transition={{ duration: 0.45, ease: EASE }}
              >
                <img
                  src={current.src}
                  srcSet={current.srcSet}
                  sizes="(max-width: 960px) 92vw, 700px"
                  width={current.width}
                  height={current.height}
                  alt={current.alt}
                  loading="lazy"
                  decoding="async"
                />
              </motion.figure>
            </AnimatePresence>

            {current.id === "top"
              ? FEATURES.flatMap((feature, index) =>
                  feature.markers.map((marker) => (
                    <button
                      key={`${feature.id}-${marker.label}`}
                      type="button"
                      className={`mp-hotspot ${featureIndex === index ? "is-active" : ""}`}
                      style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
                      onClick={() => setFeatureIndex(index)}
                      aria-label={`Repère ${feature.number} : ${marker.label}`}
                      aria-pressed={featureIndex === index}
                    >
                      <span>{feature.number}</span>
                    </button>
                  )),
                )
              : null}

            {current.id === "top" ? (
              <span className="mp-viewer-hint" aria-hidden="true">
                <MousePointer2 size={14} />
                Touchez les repères
              </span>
            ) : null}
          </div>

          <div className="mp-viewer-strip" role="group" aria-label="Choisir un angle du prototype">
            {VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`mp-view-tab ${view === item.id ? "is-active" : ""}`}
                onClick={() => setView(item.id)}
                aria-pressed={view === item.id}
              >
                <span className="mp-view-thumb" aria-hidden="true">
                  <img src={item.src.replace("-960.webp", "-480.webp")} alt="" width={480} height={item.height} loading="lazy" />
                </span>
                <span>{item.tab}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mp-viewer-panel">
          <p className="mp-mono mp-viewer-kicker">
            {String(VIEWS.findIndex((item) => item.id === view) + 1).padStart(2, "0")} / {current.kicker}
          </p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current.id}
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: EASE }}
            >
              <h3 className="mp-viewer-title">{current.title}</h3>
              <p className="mp-viewer-desc">{current.description}</p>

              {current.id === "top" ? (
                <>
                  <ul className="mp-feature-list">
                    {FEATURES.map((feature, index) => (
                      <li key={feature.id}>
                        <button
                          type="button"
                          className={`mp-feature-btn ${featureIndex === index ? "is-active" : ""}`}
                          onClick={() => setFeatureIndex(index)}
                          aria-pressed={featureIndex === index}
                        >
                          <span className="mp-feature-num">{feature.number}</span>
                          <span>{feature.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="mp-feature-detail" aria-live="polite">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.p
                        key={activeFeature.id}
                        initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                        transition={{ duration: 0.22, ease: EASE }}
                      >
                        <strong>{activeFeature.title}.</strong> {activeFeature.body}
                      </motion.p>
                    </AnimatePresence>
                  </div>
                </>
              ) : (
                <ul className="mp-points">
                  {current.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
            </motion.div>
          </AnimatePresence>

          <p className="mp-viewer-credit">
            Photos retouchées en studio à partir du prototype réel. Le boîtier bleu est un prototype imprimé en 3D.
          </p>
        </div>
      </div>

      <div className="mp-otherviews">
        {OTHER_VIEWS.map((item, index) => (
          <figure className={`mp-otherview mp-otherview--${index}`} key={item.src}>
            <img
              src={item.src}
              srcSet={item.srcSet}
              sizes="(max-width: 760px) 92vw, 460px"
              width={item.width}
              height={item.height}
              alt={item.alt}
              loading="lazy"
              decoding="async"
            />
            <figcaption>{item.caption}</figcaption>
          </figure>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        className="mp-lightbox"
        aria-label="Visuel agrandi du prototype"
        onClose={() => setModal(null)}
        onClick={(event) => {
          if (event.target === dialogRef.current) setModal(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") stepModal(1);
          if (event.key === "ArrowLeft") stepModal(-1);
        }}
      >
        {modalView ? (
          <div className="mp-lightbox-inner">
            <div className="mp-lightbox-bar">
              <span className="mp-mono">
                {modalView.kicker} — prototype 01
              </span>
              <button
                type="button"
                className="mp-icon-btn mp-icon-btn--light"
                onClick={() => setModal(null)}
                aria-label="Fermer le visuel agrandi"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="mp-lightbox-media">
              <button
                type="button"
                className="mp-lightbox-nav mp-lightbox-nav--prev"
                onClick={() => stepModal(-1)}
                aria-label="Visuel précédent"
              >
                <ChevronLeft size={22} aria-hidden="true" />
              </button>
              <img src={modalView.src} width={modalView.width} height={modalView.height} alt={modalView.alt} />
              <button
                type="button"
                className="mp-lightbox-nav mp-lightbox-nav--next"
                onClick={() => stepModal(1)}
                aria-label="Visuel suivant"
              >
                <ChevronRight size={22} aria-hidden="true" />
              </button>
            </div>
            <p className="mp-lightbox-caption">{modalView.description}</p>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
