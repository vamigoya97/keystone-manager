"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { GalleryItem } from "@/lib/keystones";
import { formatDuration, isDarkColor, itemTitle } from "@/lib/gallery";

/**
 * Audio notes in the vault: they play right in their card instead of opening
 * the full-screen viewer. Title on top, a round play/pause button and a
 * waveform of rounded bars that fills in as it plays; tap or drag the
 * waveform to seek. Starting one note pauses any other that's playing.
 *
 * The waveform is drawn from the note's own key, so each note has a steady,
 * distinct shape without decoding the audio.
 */

/** Window event: a note started; every other note pauses. */
const PLAYING = "plate-audio-playing";

/** Bar heights (0–1) for a note: a soft swell with some grain, tapered at both ends. */
function waveform(seed: string, count: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const phase = rand() * Math.PI * 2;
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const swell = 0.55 + 0.45 * Math.sin(t * Math.PI * 2.4 + phase);
    const taper = Math.min(1, t * 6, (1 - t) * 6) * 0.6 + 0.4;
    return Math.max(0.18, Math.min(1, swell * taper * (0.78 + rand() * 0.22)));
  });
}

/**
 * The card's colors as CSS variables: --a-bg, --a-accent, --a-on-accent, plus color and --p-slate for
 * the text. Unset ones keep the vault's own; an unset text color turns light or dark to suit a set background.
 */
export function audioColors(style: GalleryItem["audioCard"]): CSSProperties {
  const bg = style?.background;
  const text = style?.text ?? (bg ? (isDarkColor(bg) ? "#F2F2F0" : "#161616") : undefined);
  const accent = style?.accent ?? text;
  return {
    ...(bg ? { ["--a-bg" as string]: bg } : {}),
    ...(text ? { color: text, ["--p-slate" as string]: `color-mix(in srgb, ${text} 66%, transparent)` } : {}),
    ...(accent ? { ["--a-accent" as string]: accent, ["--a-on-accent" as string]: isDarkColor(accent) ? "#F2F2F0" : "#161616" } : {}),
  };
}

/** The card's look; without handlers it's a still picture (console previews, tile fallbacks). */
export function AudioNote({
  item,
  progress = 0,
  playing = false,
  elapsed,
  onToggle,
  onSeek,
}: {
  item: GalleryItem;
  /** 0–1 through the note. */
  progress?: number;
  playing?: boolean;
  /** Seconds played, shown while it plays. */
  elapsed?: number;
  onToggle?: () => void;
  onSeek?: (fraction: number) => void;
}) {
  const wide = !!item.wide;
  const bars = useMemo(() => waveform(item.key ?? item.src, wide ? 44 : 22), [item.key, item.src, wide]);
  const track = useRef<HTMLDivElement>(null);
  const live = !!onToggle;
  const title = itemTitle(item);
  const time = playing || progress > 0 ? formatDuration(elapsed) || "0:00" : formatDuration(item.duration) || "Audio";

  function seekAt(clientX: number) {
    const r = track.current?.getBoundingClientRect();
    if (!r || !onSeek) return;
    onSeek(Math.min(1, Math.max(0, (clientX - r.left) / r.width)));
  }
  function onKey(e: KeyboardEvent) {
    if (!onSeek) return;
    const step = item.duration ? 5 / item.duration : 0.05;
    if (e.key === "ArrowRight") { e.preventDefault(); onSeek(Math.min(1, progress + step)); }
    if (e.key === "ArrowLeft") { e.preventDefault(); onSeek(Math.max(0, progress - step)); }
  }

  return (
    <div className={`flex h-full w-full flex-col justify-center bg-[var(--a-bg,var(--p-raised))] text-left ${wide ? "gap-2.5 px-5 py-3" : "gap-2 p-3"}`} style={audioColors(item.audioCard)}>
      {/* The operator's title, if any: never the file name. */}
      {title && <p className={`font-semibold leading-snug ${wide ? "truncate text-[15px]" : "line-clamp-2 text-[13px]"}`}>{title}</p>}
      <div className={`flex items-center ${wide ? "gap-3" : "gap-2"}`}>
        {live ? (
          <button
            type="button"
            onClick={onToggle}
            aria-label={`${playing ? "Pause" : "Play"} ${title || "audio note"}`}
            className={`flex shrink-0 items-center justify-center rounded-full bg-[var(--a-accent,var(--p-ink))] text-[var(--a-on-accent,var(--p-on-ink))] transition-transform active:scale-95 focus-visible:outline-offset-2 ${wide ? "size-11" : "size-8"}`}
          >
            {playing ? <PauseGlyph className={wide ? "size-5" : "size-4"} /> : <PlayGlyph className={wide ? "size-5" : "size-4"} />}
          </button>
        ) : (
          <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full bg-[var(--a-accent,var(--p-ink))] text-[var(--a-on-accent,var(--p-on-ink))] ${wide ? "size-11" : "size-8"}`}>
            <PlayGlyph className={wide ? "size-5" : "size-4"} />
          </span>
        )}
        <div
          ref={track}
          role={live ? "slider" : undefined}
          tabIndex={live ? 0 : undefined}
          aria-label={live ? `Position in ${title || "audio note"}` : undefined}
          aria-valuemin={live ? 0 : undefined}
          aria-valuemax={live ? 100 : undefined}
          aria-valuenow={live ? Math.round(progress * 100) : undefined}
          aria-valuetext={live ? time : undefined}
          aria-hidden={live ? undefined : true}
          onPointerDown={live ? (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); seekAt(e.clientX); } : undefined}
          onPointerMove={live ? (e: PointerEvent<HTMLDivElement>) => { if (e.buttons) seekAt(e.clientX); } : undefined}
          onKeyDown={live ? onKey : undefined}
          className={`flex min-w-0 flex-1 touch-none items-center gap-[2px] focus-visible:outline-offset-4 ${live ? "cursor-pointer" : ""} ${wide ? "h-10" : "h-8"}`}
        >
          {bars.map((v, i) => (
            <span
              key={i}
              className="min-w-[2px] flex-1 rounded-full transition-colors duration-150"
              style={{ height: `${Math.round(v * 100)}%`, background: (i + 0.5) / bars.length <= progress ? "var(--a-accent, var(--p-ink))" : "color-mix(in srgb, var(--a-accent, var(--p-ink)) 32%, transparent)" }}
            />
          ))}
        </div>
        <span className="shrink-0 text-[12px] tabular-nums text-[var(--p-slate)]">{time}</span>
      </div>
    </div>
  );
}

/** An audio note that plays in its card. */
export default function AudioCard({ item }: { item: GalleryItem }) {
  const audio = useRef<HTMLAudioElement>(null);
  // Per card, not per file: the same note can appear twice (e.g. side-by-side previews).
  const id = useId();
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  // Only one note at a time.
  useEffect(() => {
    const other = (e: Event) => { if ((e as CustomEvent<string>).detail !== id) audio.current?.pause(); };
    window.addEventListener(PLAYING, other);
    return () => window.removeEventListener(PLAYING, other);
  }, [id]);

  function toggle() {
    const a = audio.current;
    if (!a) return;
    if (a.paused) {
      window.dispatchEvent(new CustomEvent(PLAYING, { detail: id }));
      a.play().catch(() => setPlaying(false));
    } else a.pause();
  }
  function seek(fraction: number) {
    const a = audio.current;
    if (!a || !Number.isFinite(a.duration)) return;
    a.currentTime = fraction * a.duration;
    setProgress(fraction);
    setElapsed(a.currentTime);
  }

  return (
    <>
      <AudioNote item={item} progress={progress} playing={playing} elapsed={elapsed} onToggle={toggle} onSeek={seek} />
      <audio
        ref={audio}
        src={item.src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          setElapsed(a.currentTime);
          setProgress(a.duration ? a.currentTime / a.duration : 0);
        }}
        onEnded={() => { setPlaying(false); setProgress(0); setElapsed(0); }}
        className="hidden"
      />
    </>
  );
}

function PlayGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M8 5.5v13l11-6.5z" />
    </svg>
  );
}

function PauseGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <rect x="6.5" y="5" width="4" height="14" rx="1.2" />
      <rect x="13.5" y="5" width="4" height="14" rx="1.2" />
    </svg>
  );
}
