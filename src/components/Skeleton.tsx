/** Squelette de chargement : même forme que le contenu attendu. */
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-2xl bg-slate-900/[0.06] dark:bg-white/10 ${className}`}
    />
  );
}
