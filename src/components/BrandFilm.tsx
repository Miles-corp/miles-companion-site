import { useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";

const FILM_SRC = "/assets/miles-film-sound.mp4";
const FILM_POSTER = "/assets/img/film-poster-1600.webp";
const FILM_POSTER_SMALL = "/assets/img/film-poster-960.webp";
const FILM_LENGTH = "0:14";

/**
 * Le film de marque, intégré à la page publique.
 *
 * Rien n'est téléchargé avant le clic : l'affiche suffit au premier rendu.
 * Au clic, le lecteur natif prend le relais (son, plein écran, replay).
 */
export function BrandFilm() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);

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
    <div className="mp-film-wrap">
      <div className="mp-film-frame">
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
            aria-label={`Lancer le film Miles Box, ${FILM_LENGTH} avec son`}
          >
            <img
              src={FILM_POSTER}
              srcSet={`${FILM_POSTER_SMALL} 960w, ${FILM_POSTER} 1600w`}
              sizes="(max-width: 760px) 92vw, 1120px"
              width={1600}
              height={900}
              alt="Affiche du film Miles Box : le monogramme MILES lumineux au centre d'un tunnel de lumière bleue."
              loading="lazy"
              decoding="async"
            />
            <span className="mp-film-shade" aria-hidden="true" />
            <span className="mp-film-play" aria-hidden="true">
              <Play size={26} fill="currentColor" strokeWidth={0} />
            </span>
            <span className="mp-film-meta">
              <strong>Lancer le film</strong>
              <small>{FILM_LENGTH} · avec son</small>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
