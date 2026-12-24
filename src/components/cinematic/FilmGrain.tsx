const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http%3A//www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.86' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.6'/%3E%3C/svg%3E\")";

/** Grain 35 mm animé par pas, purement décoratif (aucune image distante). */
export function FilmGrain() {
  return <div className="mp-grain" aria-hidden="true" style={{ backgroundImage: GRAIN }} />;
}
