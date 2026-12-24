import { FilmGrain } from "./FilmGrain";
import { GlowCursor } from "./GlowCursor";
import LiquidChrome from "../fx/LiquidChrome/LiquidChrome";

/**
 * Couches d'atmosphère communes aux pages publiques : fond Liquid Chrome
 * (React Bits, remplace l'ancienne vidéo de soie), grain et curseur lumineux.
 */
export function FilmAtmosphere({
  variant = "blue",
  liquid = true,
}: {
  variant?: "blue" | "violet";
  liquid?: boolean;
}) {
  return (
    <>
      {liquid ? (
        <div className={`mp-liquid-bg mp-liquid-bg--${variant}`} aria-hidden="true">
          <LiquidChrome
            color={variant === "violet" ? "#d7c6ff" : "#b9c9ff"}
            speed={0.14}
            amplitude={0.22}
            frequencyX={2.5}
            frequencyY={2.5}
            detail={3}
            thickness={1.15}
            roughness={0.2}
            exposure={0.9}
            interactive={false}
            intro
            lightMode={false}
            maxDevicePixelRatio={1.5}
            style={{ position: "absolute", inset: 0 }}
          />
        </div>
      ) : null}
      <FilmGrain />
      <GlowCursor />
    </>
  );
}
