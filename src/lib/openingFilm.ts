/**
 * Sources du film d'ouverture pré-rendu (Blender Cycles, 6,2 s à 60 fps).
 *
 * Desktop / paysage : 1080p MP4 H.264 (2,1 Mo, décodage matériel) — le
 * 1440p d'origine (9,4 Mo) reste disponible pour les très grands écrans mais
 * n'est plus imposé au premier écran. Mobile / portrait : 720p MP4 (1,5 Mo).
 *
 * Les fichiers (v2 : EXR linéaire + post LUT AgX) sont produits par tools/intro-film/auto.py final. S'ils sont
 * absents ou illisibles, CurtainReveal bascule automatiquement sur la scène
 * WebGL CurtainWord3D.
 */
export interface OpeningFilmSources {
  webm: string | null;
  mp4: string;
}

export const OPENING_FILM_1440_WEBM = "/assets/video/miles-intro-v2-1440p.webm";
export const OPENING_FILM_1440_MP4 = "/assets/video/miles-intro-v2-1440p.mp4";
export const OPENING_FILM_1080_MP4 = "/assets/video/miles-intro-v2-1080p.mp4";
export const OPENING_FILM_720_MP4 = "/assets/video/miles-intro-v2-720p.mp4";

export function pickOpeningFilmSources(options: { width: number; portrait: boolean }): OpeningFilmSources {
  if (options.width < 900 || options.portrait) {
    return { webm: null, mp4: OPENING_FILM_720_MP4 };
  }
  return { webm: null, mp4: OPENING_FILM_1080_MP4 };
}
