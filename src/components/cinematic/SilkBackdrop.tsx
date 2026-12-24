import { useEffect, useRef, useState } from "react";

/**
 * Fond d'ambiance « soie / lumières liquides » : boucle vidéo sombre locale
 * (aucune ressource distante), voile de lecture et halos. En mouvement réduit,
 * aucune vidéo n'est lue : seuls les dégradés statiques restent.
 */
export function SilkBackdrop({ variant = "blue" }: { variant?: "blue" | "violet" }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || reduced) return undefined;
    video.playbackRate = 0.82;
    const play = () => {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
    };
    const onVisibility = () => {
      if (document.hidden) video.pause();
      else play();
    };
    play();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [reduced]);

  return (
    <div className="mp-silk" aria-hidden="true" data-variant={variant}>
      {!reduced && !failed ? (
        <video
          ref={videoRef}
          className="mp-silk-video"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          tabIndex={-1}
          onError={() => setFailed(true)}
        >
          <source src={`/assets/video/silk-${variant}.mp4`} type="video/mp4" />
        </video>
      ) : null}
      <span className="mp-silk-veil" />
      <span className="mp-silk-halo" />
    </div>
  );
}
