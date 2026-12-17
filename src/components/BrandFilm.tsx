import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { Clapperboard, Maximize2, Play, RotateCcw, Volume2 } from "lucide-react";

const FILM_SRC = "/assets/miles-film-sound.mp4";
const FILM_POSTER = "/assets/img/film-poster-1600.webp";
const FILM_POSTER_SMALL = "/assets/img/film-poster-960.webp";
const FILM_LENGTH = "0:14";

/**
 * Le film de marque, intégré à la page publique.
 *
 * Rien n'est téléchargé avant le clic : l'affiche suffit au premier rendu.
 * Au clic, le lecteur natif prend le relais (son, plein écran, replay).
 * Le cadre accompagne le défilement comme une visionneuse que l'on approche.
 */
export function BrandFilm() {
  const reduceMotion = useReducedMotion() ?? false;
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);

  const { scrollYProgress } = useScroll({
    target: frameRef,
    offset: ["start end", "center 0.5"],
  });
  const scale = useTransform(scrollYProgress, [0, 1], [0.94, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.75], [0.5, 1]);

  useEffect(() => {
    if (!started) return;
    const player = videoRef.current;
    if (!player) return;
    player.play().catch(() => {
      /* lecture refusée : les contrôles natifs restent disponibles */
    });
  }, [started]);

  function startFilm() {
    setEnded(false);
    setStarted(true);
  }

  function replay() {
    const player = videoRef.current;
    if (!player) return;
    setEnded(false);
    player.currentTime = 0;
    player.play().catch(() => undefined);
  }

  return (
    <div className="mp-film-wrap" ref={frameRef}>
      <motion.div
        className="mp-film-frame"
        style={reduceMotion || started ? undefined : { scale, opacity }}
      >
        {started ? (
          <div className="mp-film-player">
            <video
              ref={videoRef}
              id="mp-film-video"
              className="mp-film-video"
              src={FILM_SRC}
              poster={FILM_POSTER}
              controls
              autoPlay
              playsInline
              preload="auto"
              onPlay={() => setEnded(false)}
              onEnded={() => setEnded(true)}
            >
              Votre navigateur ne peut pas lire cette vidéo.{" "}
              <a href={FILM_SRC}>Ouvrir le film</a>.
            </video>
            {ended ? (
              <button type="button" className="mp-film-replay" onClick={replay}>
                <RotateCcw size={15} aria-hidden="true" />
                Revoir le film
              </button>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            id="mp-film-play"
            className="mp-film-poster"
            onClick={startFilm}
          >
            <img
              src={FILM_POSTER}
              srcSet={`${FILM_POSTER_SMALL} 960w, ${FILM_POSTER} 1600w`}
              sizes="(max-width: 760px) 92vw, 1180px"
              width={1600}
              height={900}
              alt="Affiche du film Miles Box : le monogramme MILES lumineux au centre d'un tunnel de lumière bleue."
              loading="lazy"
              decoding="async"
            />
            <span className="mp-film-shade" aria-hidden="true" />
            <span className="mp-film-chips">
              <span className="mp-film-chip">
                <Clapperboard size={13} />
                Film de marque
              </span>
              <span className="mp-film-chip">
                <Volume2 size={13} />
                Avec son · {FILM_LENGTH}
              </span>
            </span>
            <span className="mp-film-cta">
              <span className="mp-film-play" aria-hidden="true">
                <Play size={24} fill="currentColor" strokeWidth={0} />
              </span>
              <span className="mp-film-cta-text">
                <strong>Lancer le film</strong>
                <small>
                  {FILM_LENGTH} · plein écran possible
                  <Maximize2 size={11} aria-hidden="true" />
                </small>
              </span>
            </span>
          </button>
        )}
      </motion.div>
    </div>
  );
}
