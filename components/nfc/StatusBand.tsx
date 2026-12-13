/**
 * A black band the height of the phone's status bar, first on every member page,
 * so pages start below the clock and battery instead of under them (pages run
 * edge to edge: viewport-fit=cover, app/layout.tsx). It scrolls away with the
 * page, and is nothing in the console's contained previews.
 */
export default function StatusBand({ contained = false }: { contained?: boolean }) {
  return contained ? null : <div aria-hidden className="relative h-[env(safe-area-inset-top)] shrink-0 bg-black" />;
}
