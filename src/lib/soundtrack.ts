/**
 * Bande-son de la page publique MILES : trois morceaux libres sous Pixabay
 * Content License — « Trap Instrumental » (Sub_Clair) pour l'ouverture et le
 * récit, « Disco Instrumental » (Sub_Clair) pour la Miles Box et l'écosystème,
 * « Retro Funky Groove » (Bombinsound) pour la fin — remasterisés au même
 * niveau et joués en lecture continue avec une transition séquentielle (fondu
 * de sortie, court silence, fondu d'entrée) : une seule piste joue à la fois.
 * Les sections de la page pointent vers un morceau et un repère précis (aperçu).
 */
export interface ScoreTrack {
  id: string;
  title: string;
  artist: string;
  url: string;
  /** Durée en secondes (mesurée sur le fichier). */
  duration: number;
  /** Point d'entrée par défaut dans le morceau, en secondes. */
  start: number;
  /** Tonalité estimée (analyse chroma) pour les transitions harmoniques. */
  key: string;
  /** Tempo estimé (BPM). */
  bpm: number;
}

export const SCORE_TRACKS: ScoreTrack[] = [
  {
    id: "sub-clair-trap",
    title: "Trap Instrumental — Sub_Clair",
    artist: "Sub_Clair · Pixabay Content License",
    url: "/assets/audio/sub_clair-trap-instrumental.mp3",
    duration: 135,
    start: 0,
    key: "—",
    bpm: 163,
  },
  {
    id: "sub-clair-disco",
    title: "Disco Instrumental — Sub_Clair",
    artist: "Sub_Clair · Pixabay Content License",
    url: "/assets/audio/sub_clair-disco-instrumental.mp3",
    duration: 141,
    start: 0,
    key: "—",
    bpm: 116,
  },
  {
    id: "bombinsound-retro-funky",
    title: "Retro Funky Groove (Version 2) — Bombinsound",
    artist: "Bombinsound · Pixabay Content License",
    url: "/assets/audio/bombinsound-retro-funky-groove-2.mp3",
    duration: 64,
    start: 0,
    key: "—",
    bpm: 0,
  },
];

export interface ScoreSection {
  id: string;
  label: string;
  /** Index dans SCORE_TRACKS. */
  track: number;
  /** Début du repère dans le morceau, en secondes. */
  start: number;
}

export const SCORE_SECTIONS: ScoreSection[] = [
  { id: "intro", label: "Ouverture", track: 0, start: 0 },
  { id: "idees", label: "Deux idées", track: 0, start: 40 },
  { id: "createurs", label: "Deux créateurs", track: 0, start: 84 },
  { id: "box", label: "La Miles Box", track: 1, start: 0 },
  { id: "box-film", label: "La Miles Box — film", track: 1, start: 28 },
  { id: "ecosysteme", label: "Écosystème", track: 1, start: 56 },
  { id: "ensemble", label: "Construire ensemble", track: 2, start: 0 },
  { id: "outro", label: "Outro", track: 2, start: 32 },
];

/** Première piste (compatibilité avec les anciens imports). */
export const SCORE_URL = SCORE_TRACKS[0].url;
/** Durée de référence de la première piste. */
export const SCORE_DURATION = SCORE_TRACKS[0].duration;

const SECTION_BY_ID = new Map(SCORE_SECTIONS.map((section) => [section.id, section]));

/** Point d'entrée par défaut d'une piste (secondes). */
export function trackStart(index: number): number {
  return SCORE_TRACKS[index]?.start ?? 0;
}

/** Index de piste associé à une section de page (0 par défaut). */
export function trackIndexForSection(id: string): number {
  return SECTION_BY_ID.get(id)?.track ?? 0;
}

/** Repère de départ (secondes) dans la piste associée à une section. */
export function cueForSection(id: string): number {
  return SECTION_BY_ID.get(id)?.start ?? 0;
}

/** Section musicale active à un instant donné d'une piste. */
export function sectionAtTime(time: number, track = 0): ScoreSection {
  const sections = SCORE_SECTIONS.filter((section) => section.track === track);
  let current = sections[0] ?? SCORE_SECTIONS[0];
  for (const section of sections) {
    if (time >= section.start) current = section;
    else break;
  }
  return current;
}

/**
 * Index de piste suivant selon le mode de lecture : la playlist enchaîne les
 * trois morceaux en boucle, les autres modes rebouclent le morceau courant.
 */
export function nextTrackIndex(
  mode: "override" | "single" | "sections" | "playlist",
  current: number,
  count: number = SCORE_TRACKS.length,
): number {
  const total = Math.max(1, count);
  const safe = ((current % total) + total) % total;
  return mode === "playlist" ? (safe + 1) % total : safe;
}

/** Formate un temps en m:ss. */
export function formatScoreTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
