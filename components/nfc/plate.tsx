"use client";

/* eslint-disable @next/next/no-img-element */
import GlowBars from "@/components/GlowBars";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { galleryKind, type GalleryItem, type MemberDrop, type PublicKeystone, type ThemeMedia } from "@/lib/keystones";
import { ORIGINAL_TITLE, UNTITLED_DROP, itemDrop } from "@/lib/drops";
import { formatDuration } from "@/lib/gallery";
import { mediaUrl, resolveTheme } from "@/lib/theme";
import { animate, motion, useMotionValue, useTransform, useReducedMotion as useMotionReducedMotion } from "motion/react";
import Link from "next/link";
import type { AccessStatus } from "@/lib/useAccess";
import type { MemberKeystone } from "./member";
import TokenCard from "./TokenCard";
import QrCode from "./QrCode";
import RichText from "./RichText";
import MemberBackground from "./MemberBackground";
import AudioCard, { AudioNote } from "./AudioCard";
import { borderCss, dropAspect, dropsStyle, keystoneShadow, keystonesStyle, saturationFilter, shiftCss, type KeystonesStyle } from "@/lib/appearance";
import { MediaView } from "./themed";

/**
 * Plate: the member screens (claim, vault, home). The uploaded media is the
 * page: the artwork centred on the operator's background, gallery items tiled
 * with hairline gaps, and everything else set quietly in neutral ink. No glow,
 * blur, confetti or entrance motion; each claim step is one icon and the slide
 * button. The Customize and Gallery tabs preview these same components.
 */

export type PlateKeystone = Omit<PublicKeystone, "galleryCount">;

export type MintPhase = "idle" | "minting" | "minted" | "error";

/**
 * Where this visitor's claim session stands: a chip tap still being checked
 * or rejected, verified by a chip, or none at all.
 */
export type ClaimAccess = "verifying" | "failed" | "chip" | null;

/** Fill the parent (phone previews) or the screen. */
const height = (contained: boolean) => (contained ? "min-h-full" : "min-h-[100dvh]");

export const PLATE: CSSProperties = {
  ["--p-page" as string]: "#E5E5E2",
  ["--p-raised" as string]: "#F1F1EF",
  ["--p-ink" as string]: "#161616",
  ["--p-slate" as string]: "#66665F",
  ["--p-rule" as string]: "#CDCDC8",
  ["--p-alert" as string]: "#9A3A2C",
  ["--p-on-ink" as string]: "#F1F1EF",
};

const page = "bg-[var(--p-page)] text-[var(--p-ink)] [font-family:var(--font-plate),system-ui,sans-serif] antialiased";

/** Ink and rules for text set over a dark background color or media. */
export const ON_DARK = {
  ["--p-ink" as string]: "#F2F2F0",
  ["--p-slate" as string]: "rgba(242,242,240,0.66)",
  ["--p-rule" as string]: "rgba(242,242,240,0.2)",
  ["--p-raised" as string]: "rgba(242,242,240,0.08)",
  ["--p-alert" as string]: "#F0A595",
  ["--p-on-ink" as string]: "#161616",
};

function isDark(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4;
}

/**
 * The operator's background (Customize → Background) for everything under the
 * media: a color, and optionally an image or looping video dimmed beneath the
 * text. Ink flips to light whenever the background is dark. The artwork and
 * gallery themselves are never covered.
 */
function Backdrop({ keystone, children, className = "" }: { keystone: PlateKeystone; children: ReactNode; className?: string }) {
  const style = resolveTheme(keystone).claim.style;
  const media = keystone.theme?.background?.media;
  const color = style.backgroundColor;
  // Faint media (low opacity) leaves the color in charge of the ink.
  const dark = (!!media && style.opacity >= 50) || (!!color && isDark(color));
  const vars: CSSProperties = {
    ...(color ? { ["--p-page" as string]: color } : {}),
    ...(dark ? ON_DARK : {}),
    ...(style.text.color ? { ["--p-ink" as string]: style.text.color } : {}),
  };
  return (
    <div className={`relative isolate bg-[var(--p-page)] text-[var(--p-ink)] ${className}`} style={vars}>
      {media && (
        <div aria-hidden className="absolute inset-0 -z-10" style={{ opacity: style.opacity / 100, filter: saturationFilter(style.saturation) }}>
          <MediaView media={media} className="h-full w-full object-cover" />
          {/* Darkened only as much as the operator chose (Customize → Darken); none by default. */}
          {style.dim > 0 && <div className="absolute inset-0 bg-black" style={{ opacity: style.dim / 100 }} />}
        </div>
      )}
      {children}
    </div>
  );
}

// ── Attributes ───────────────────────────────────────────────────

const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const day = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`));

/** The contract's attributes, in the order they're written on chain, as people read them. */
function attributes(k: PlateKeystone): [string, string][] {
  const rows: [string, string][] = [];
  if (k.location) rows.push(["Location", k.location]);
  if (k.startDate) rows.push(k.endDate && k.endDate !== k.startDate ? ["Dates", `${day(k.startDate)} to ${day(k.endDate)}`] : ["Date", day(k.startDate)]);
  for (const t of k.traits ?? []) rows.push([t.key, t.value]);
  return rows;
}

function Details({ keystone, heading }: { keystone: PlateKeystone; heading?: string }) {
  const rows = attributes(keystone);
  return (
    <div className="px-5">
      {heading && <h2 className="mb-3 text-[20px] font-semibold leading-tight tracking-[-0.01em]">{heading}</h2>}
      {keystone.description && <p className="max-w-[60ch] whitespace-pre-line text-[15px] leading-[1.6]">{keystone.description}</p>}
      {rows.length > 0 && (
        <dl className="mt-6 border-t border-[var(--p-rule)] text-[14px]">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 border-b border-[var(--p-rule)] py-3">
              <dt className="text-[var(--p-slate)]">{k}</dt>
              <dd className="tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function InkButton({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className="h-12 w-full rounded-md bg-[var(--p-ink)] text-[15px] font-medium text-[var(--p-on-ink)] focus-visible:outline-offset-2 active:opacity-85"
    >
      {children}
    </button>
  );
}

// ── Claim motion set ─────────────────────────────────────────────

/** Whether the visitor asked for less motion (the motion set then stays still). */
function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

function MotionArtwork({
  keystone,
  developed,
  checking,
  pressKey,
}: {
  keystone: PlateKeystone;
  developed: boolean;
  checking: boolean;
  pressKey: number;
}) {
  const reduced = useReducedMotion();
  return (
    <div
      key={pressKey}
      className={`relative overflow-hidden ${pressKey > 0 && !reduced ? "plate-press" : ""}`}
    >
      <TokenCard keystone={keystone} />
      {!developed && !reduced && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden mix-blend-overlay"
          style={{ opacity: checking ? 0.55 : 0.35 }}
        >
          <div className="plate-grain" />
        </div>
      )}
    </div>
  );
}

// ── Claim ────────────────────────────────────────────────────────

const gemstoneParticles = [
  { rough: [14, 13], cut: [18, 13] },
  { rough: [28, 9], cut: [30, 13] },
  { rough: [44, 15], cut: [42, 13] },
  { rough: [49, 29], cut: [50, 25] },
  { rough: [45, 40], cut: [40, 38] },
  { rough: [34, 48], cut: [30, 50] },
  { rough: [19, 46], cut: [20, 38] },
  { rough: [9, 31], cut: [10, 25] },
  { rough: [19, 25], cut: [22, 25] },
  { rough: [35, 22], cut: [38, 25] },
  { rough: [27, 37], cut: [30, 36] },
];

const roughOutline = "M 14 13 L 28 9 L 44 15 L 49 29 L 45 40 L 34 48 L 19 46 L 9 31 Z";
const cutOutline = "M 18 13 L 30 13 L 42 13 L 50 25 L 40 38 L 30 50 L 20 38 L 10 25 Z";

function AlignmentDiamond({ aligned, busy, reduceMotion }: {
  aligned: boolean;
  busy: boolean;
  reduceMotion: boolean;
}) {
  const progress = useMotionValue(aligned ? 1 : 0);
  const outline = useTransform(progress, [0, 1], [roughOutline, cutOutline]);
  const fillOpacity = useTransform(progress, [0, 1], [0.06, 0.1]);
  const cutFacets = useTransform(progress, [0.65, 1], [0, 1]);
  const roughFacets = useTransform(progress, [0, 0.55], [0.45, 0]);
  const duration = reduceMotion ? 0 : 0.8;
  const transition = { duration, ease: "easeInOut" } as const;

  useEffect(() => {
    if (reduceMotion) {
      progress.jump(aligned ? 1 : 0);
      return;
    }
    const animation = animate(progress, aligned ? 1 : 0, { duration, ease: "easeInOut" });
    return () => animation.stop();
  }, [aligned, duration, progress, reduceMotion]);

  return (
    <motion.svg
      aria-hidden="true"
      viewBox="0 0 60 60"
      className="size-12 overflow-visible"
      fill="none"
      initial={false}
      animate={reduceMotion ? { y: 0 } : { y: [0, busy ? -3 : -1.5, 0] }}
      transition={{ duration: reduceMotion ? 0 : busy ? 1.6 : 2.8, ease: "easeInOut", repeat: reduceMotion ? 0 : Infinity }}
    >
      <motion.path
        style={{ d: outline, fillOpacity }}
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <motion.g style={{ opacity: cutFacets }}>
        <path d="M 18 13 L 22 25 L 10 25 M 42 13 L 38 25 H 50 M 30 13 L 22 25 H 38 Z"
          fill="currentColor" fillOpacity="0.12" />
        <path d="M 38 25 H 50 L 30 50 Z" fill="currentColor" fillOpacity="0.22" />
        <path d="M 10 25 H 50 M 18 13 L 22 25 L 30 50 L 38 25 L 42 13 M 22 25 L 30 13 L 38 25"
          stroke="currentColor" strokeWidth="0.9" strokeLinejoin="round" />
      </motion.g>
      <motion.path
        style={{ opacity: roughFacets }}
        d="M 14 13 L 19 25 L 9 31 M 19 25 L 35 22 L 44 15 M 19 25 L 27 37 L 34 48 M 27 37 L 35 22 L 45 40"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      {gemstoneParticles.map(({ rough, cut }, index) => {
        const [x, y] = aligned ? cut : rough;
        return (
          <motion.circle
            key={index}
            initial={false}
            animate={{ cx: x, cy: y }}
            transition={{ ...transition, duration: reduceMotion ? 0 : 0.68, delay: reduceMotion ? 0 : index * 0.012 }}
            r={index % 3 === 0 ? 1.55 : 1}
            fill="currentColor"
            opacity={aligned ? 0.8 : 0.55}
          />
        );
      })}
      {!reduceMotion && (
        <motion.g
          className="origin-center motion-reduce:hidden"
          animate={{ rotate: 360 }}
          transition={{ duration: busy ? 2.6 : 5.5, ease: "linear", repeat: Infinity }}
        >
          <circle cx="5" cy="29" r="1.3" fill="currentColor" opacity="0.65" />
          <circle cx="48" cy="10" r="0.9" fill="currentColor" opacity="0.5" />
          <circle cx="45" cy="51" r="1.1" fill="currentColor" opacity="0.75" />
        </motion.g>
      )}
    </motion.svg>
  );
}

export function PlateClaim({
  keystone,
  status,
  access,
  phase,
  error,
  securing = false,
  signedIn = false,
  onClaim,
  onEnter,
  contained = false,
  motion: motionSet = false,
}: {
  keystone: PlateKeystone;
  status: AccessStatus;
  access: ClaimAccess;
  phase: MintPhase;
  error?: string | null;
  /** Sign-in is open after tapping the diamond; shown as part of securing. */
  securing?: boolean;
  /** Privy reported a successful sign-in: securing moves straight on to forging and the vault. */
  signedIn?: boolean;
  onClaim?: () => void;
  onEnter?: () => void;
  contained?: boolean;
  /**
   * The motion set (design lab): film grain before alignment and an artwork
   * press and ripple when the diamond is tapped.
   */
  motion?: boolean;
}) {
  const [press, setPress] = useState(0);
  const t = resolveTheme(keystone).claim;
  const art = t.style.artwork;
  const artworkFrame: CSSProperties = {
    width: `${art.size}%`,
    borderRadius: art.radius || undefined,
    border: borderCss(art.borderWidth, art.borderColor),
    boxShadow: art.shadow ? keystoneShadow(art.shadow) : undefined,
  };
  // Once Privy reports success the screen moves on at once: no lingering "Signing in…" while access is checked.
  const vaulting = phase === "minting" || phase === "minted" || (securing && signedIn);
  const loggingIn = securing && !vaulting;
  const forging = loggingIn || phase === "minting";
  const forged = phase === "minted";
  const holder = status === "holder" && !forging && !forged;
  const ready = !holder && !forging && !forged && status !== "revoked" && status !== "loading" && access === "chip";

  let statusText: string | undefined;
  if (access === "verifying") statusText = t.verifying;
  else if (loggingIn) statusText = t.login;
  else if (vaulting) statusText = t.vault;
  else if (status === "revoked") statusText = "Your access to this keystone was revoked.";
  else if (access === "failed") statusText = `${t.failedCustom || error || t.failed} Hold your phone to the item again.`;
  else if (phase === "error") statusText = `${error ?? "Forging didn't finish."} Tap the diamond to retry.`;
  else if (ready) statusText = "Aligned. Tap the diamond to secure this keystone and open the vault.";
  else if (status === "holder") statusText = "You hold this keystone.";
  else if (access === null) statusText = "Hold your phone to the item to secure this keystone.";

  const reducedMotion = useReducedMotion();
  const aligning = access === "verifying" || (access === "chip" && status === "loading" && !vaulting);
  const action = aligning ? undefined : holder ? onEnter : ready ? onClaim : undefined;
  const aligned = !aligning && (holder || (access === "chip" && status !== "revoked"));
  const busy = aligning || loggingIn || vaulting;
  const label = holder ? t.enterButton : t.claimButton;
  const hasError = status === "revoked" || access === "failed" || phase === "error";
  const diamondText = busy ? statusText ?? t.verifying : action && !hasError ? label : statusText;

  function activateDiamond() {
    if (motionSet && !reducedMotion) setPress((n) => n + 1);
    action?.();
  }

  return (
    <div className={`flex ${height(contained)} flex-col ${page}`} style={PLATE}>
      {/* The media alone carries the claim; the name, description and attributes wait in the vault. */}
      <Backdrop keystone={keystone} className="flex flex-1 flex-col">
        <h1 className="sr-only">{keystone.name}</h1>
        <div role="status" className="sr-only">{statusText}</div>
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center">
          <motion.div
            initial={false}
            animate={{ opacity: aligning ? 0.65 : 1, y: aligning && !reducedMotion ? 5 : 0 }}
            transition={{ duration: aligned && !reducedMotion ? 0.22 : 0, ease: "easeOut" }}
          >
            {/* Customize → Keystone: width, corners, border and shadow. Standard is full width and flat. */}
            <div className="mx-auto overflow-hidden" style={artworkFrame}>
              {motionSet ? (
                <MotionArtwork
                  keystone={keystone}
                  developed={access === "chip" || status === "holder" || forging || forged}
                  checking={access === "verifying"}
                  pressKey={press}
                />
              ) : (
                <TokenCard keystone={keystone} />
              )}
            </div>
          </motion.div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-xl items-center justify-end gap-3 pl-5 pr-[max(20px,env(safe-area-inset-right))] pb-[max(24px,calc(env(safe-area-inset-bottom)+16px))]">
          {press > 0 && motionSet && (
            <span key={press} aria-hidden className="plate-ripple motion-reduce:hidden" style={{ right: 16, bottom: 18, left: "auto" }} />
          )}
          {diamondText && (
            <span aria-hidden className="px-2.5 py-1.5 text-sm font-medium text-[var(--p-ink)]">
              {diamondText}
            </span>
          )}
          <button
            type="button"
            disabled={!action}
            aria-label={busy ? statusText ?? t.verifying : label}
            aria-busy={busy}
            onClick={activateDiamond}
            className="pointer-events-auto relative grid size-16 shrink-0 place-items-center rounded-full bg-transparent text-[var(--p-ink)] enabled:cursor-pointer enabled:active:opacity-80 focus-visible:outline-offset-2"
          >
            {aligned && access === "chip" && !reducedMotion && (
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute size-10 rounded-full border border-current motion-reduce:hidden"
                initial={{ scale: 0.8, opacity: 0.65 }}
                animate={{ scale: 1.9, opacity: 0 }}
                transition={{ duration: 0.55, ease: "easeOut" }}
              />
            )}
            <AlignmentDiamond aligned={aligned} busy={busy} reduceMotion={reducedMotion} />
          </button>
        </div>
      </Backdrop>
    </div>
  );
}

// ── Vault ────────────────────────────────────────────────────────

/** Tile shape in the vault grid: photos and clips keep their own; audio notes and QR cards use fixed shapes. */
export function plateAspect(item: GalleryItem) {
  const kind = galleryKind(item);
  if (kind === "audio") return item.wide ? "8 / 3" : "4 / 3";
  if (kind === "qr") return "1 / 1";
  return `${item.width} / ${item.height}`;
}

/** Width over height of an item's tile. */
export function plateRatio(item: GalleryItem) {
  const [w, h] = plateAspect(item).split("/").map(Number);
  return w / h || 1;
}

/**
 * Flex sizing for items side by side at one shared height: each grows in
 * proportion to its width-to-height ratio, so none is cropped or padded.
 */
export const rowFlex = (item: GalleryItem) => ({ flex: `${plateRatio(item)} 1 0%`, aspectRatio: plateAspect(item) });

/** A vault row: one full-width item, or one to three items side by side at a shared height. */
export type VaultRow = { wide: true; index: number } | { wide: false; indices: number[] };

/**
 * The vault's rows, read left to right and top to bottom in gallery order.
 * Full-width items get a row each; other items sit one to three to a row at
 * a shared height.
 *
 * Once an operator has arranged the vault (any item has `sameRow` set), rows
 * follow exactly what they set, and items added since pair up after them. A
 * single item left alone (say, after a deletion) joins the row beside it when
 * there's room.
 *
 * Never arranged: items pair up automatically and no item is left alone. A
 * single item before a full-width one waits for the next item so the two sit
 * side by side (the full-width item moves down one place), and a single item
 * at the very end joins the row above.
 */
export function vaultRows(items: GalleryItem[]): VaultRow[] {
  return items.some((g) => g.sameRow !== undefined) ? arrangedRows(items) : autoRows(items);
}

/** Rows as the operator arranged them. */
function arrangedRows(items: GalleryItem[]): VaultRow[] {
  const rows: { wide: boolean; indices: number[] }[] = [];
  items.forEach((item, i) => {
    const last = rows[rows.length - 1];
    if (item.wide) rows.push({ wide: true, indices: [i] });
    else if (last && !last.wide && last.indices.length < 3 && (item.sameRow ?? (last.indices.length === 1 && items[last.indices[0]].sameRow === undefined))) {
      last.indices.push(i);
    } else rows.push({ wide: false, indices: [i] });
  });
  // A lone half-width item joins the row before it, or else the row after it, when either has room.
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (row.wide || row.indices.length !== 1) continue;
    const prev = rows[r - 1];
    const next = rows[r + 1];
    if (prev && !prev.wide && prev.indices.length < 3) {
      prev.indices.push(...row.indices);
      rows.splice(r--, 1);
    } else if (next && !next.wide && next.indices.length < 3) {
      next.indices.unshift(...row.indices);
      rows.splice(r--, 1);
    }
  }
  return rows.map((r) => (r.wide ? { wide: true, index: r.indices[0] } : { wide: false, indices: r.indices }));
}

/** Rows for a vault that's never been arranged: pairs, nothing left alone. */
function autoRows(items: GalleryItem[]): VaultRow[] {
  // First, runs of half-width items between full-width ones.
  const runs: VaultRow[] = [];
  let run: number[] = [];
  let held: number[] = [];
  const flush = () => {
    if (run.length) runs.push({ wide: false, indices: run });
    for (const i of held) runs.push({ wide: true, index: i });
    run = [];
    held = [];
  };
  items.forEach((item, i) => {
    if (item.wide) {
      // A lone item would sit by itself: hold full-width items until it has a partner.
      if (run.length === 1) held.push(i);
      else {
        flush();
        runs.push({ wide: true, index: i });
      }
    } else {
      run.push(i);
      if (held.length && run.length >= 2) flush();
    }
  });
  if (run.length === 1) {
    const lastHalf = [...runs].reverse().find((r): r is { wide: false; indices: number[] } => !r.wide);
    if (lastHalf) {
      lastHalf.indices.push(run[0]);
      run = [];
    }
  }
  flush();

  // Then each run in rows of two, three in the last row when the count is odd.
  const rows: VaultRow[] = [];
  for (const r of runs) {
    if (r.wide) {
      rows.push(r);
      continue;
    }
    const ix = r.indices;
    for (let k = 0; k < ix.length; ) {
      const take = ix.length - k === 3 ? 3 : Math.min(2, ix.length - k);
      rows.push({ wide: false, indices: ix.slice(k, k + take) });
      k += take;
    }
  }
  return rows;
}

/** One gallery item as a tile. QR codes show their card's front (the vault makes it flip). */
export function PlateTile({ item, logo }: { item: GalleryItem; logo?: string }) {
  const kind = galleryKind(item);
  if (kind === "video") {
    return (
      <>
        <video src={`${item.src}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
        <span className="absolute bottom-2 left-2 text-[11px] font-medium text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">
          {formatDuration(item.duration) || "Clip"}
        </span>
      </>
    );
  }
  if (kind === "audio") return <AudioNote item={item} />;
  if (kind === "qr") return <QrFront item={item} />;
  return <img src={item.src} alt={item.alt} loading="lazy" className="h-full w-full object-cover" />;
}

/**
 * A QR card's front, with a small code mark showing there's a code behind: the
 * label over its plain text (cards without a `front`), the label over rich
 * text, or square media edge to edge.
 */
function QrFront({ item, large = false }: { item: GalleryItem; large?: boolean }) {
  const front = item.front;
  if (front?.kind === "media") {
    return (
      <div className="relative h-full w-full overflow-hidden bg-[var(--p-raised)]">
        <QrFrontMedia media={front.media} alt={item.alt} />
        <QrMark className={`absolute bottom-3 left-3 text-white [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.6))] ${large ? "h-6 w-6" : "h-4 w-4"}`} />
      </div>
    );
  }
  return (
    <div className={`flex h-full w-full flex-col bg-[var(--p-raised)] text-left ${large ? "p-7" : "p-4"}`}>
      <span className={`font-semibold leading-snug tracking-[-0.01em] ${large ? "text-[22px]" : "line-clamp-2 text-[15px]"}`}>{item.alt}</span>
      {front?.kind === "rich" ? (
        <RichText source={front.rich} className={`mt-2 leading-[1.5] text-[var(--p-slate)] ${large ? "text-[15px]" : "line-clamp-4 text-[12px]"}`} />
      ) : (
        item.text && (
          <span className={`mt-2 whitespace-pre-line leading-[1.5] text-[var(--p-slate)] ${large ? "text-[15px]" : "line-clamp-4 text-[12px]"}`}>{item.text}</span>
        )
      )}
      <QrMark className={`mt-auto shrink-0 text-[var(--p-slate)] ${large ? "h-6 w-6" : "h-4 w-4"}`} />
    </div>
  );
}

/**
 * A QR card front's square media: an image cropped to the square, or a short
 * clip played muted on loop with no controls. Members who ask for less motion
 * get its first frame, still.
 */
function QrFrontMedia({ media, alt }: { media: ThemeMedia; alt: string }) {
  const reduced = useReducedMotion();
  const video = useRef<HTMLVideoElement>(null);
  const src = mediaUrl(media.src);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (reduced || window.matchMedia("(prefers-reduced-motion: reduce)").matches) v.pause();
    else v.play().catch(() => {});
  }, [reduced]);
  if (media.kind === "image") return <img src={src} alt={alt} loading="lazy" className="h-full w-full object-cover" />;
  return (
    <video
      ref={video}
      // The fragment shows the first frame when it isn't playing.
      src={`${src}#t=0.1`}
      muted
      loop={!reduced}
      playsInline
      preload={reduced ? "metadata" : "auto"}
      disablePictureInPicture
      aria-label={alt}
      className="h-full w-full object-cover"
    />
  );
}

/** A QR card's back: the code (with the keystone artwork in the centre) and, in the viewer, Open link. */
function QrBack({ item, logo, large = false }: { item: GalleryItem; logo?: string; large?: boolean }) {
  return (
    <div className={`flex h-full w-full flex-col items-center justify-center bg-white ${large ? "gap-5 p-8" : "p-3"}`}>
      <QrCode url={item.url ?? ""} logo={logo} className={`aspect-square ${large ? "w-full max-w-[320px]" : "w-full"}`} />
      {large && item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-[14px] font-medium text-[#161616] underline underline-offset-4"
        >
          Open link
        </a>
      )}
    </div>
  );
}

/**
 * A QR code as a two-sided card: the front carries the operator's text;
 * tapping (or Enter/Space) turns it over to the code, and again to turn it
 * back. The turn is the one motion here, and only on request.
 */
export function QrCard({ item, logo, large = false, className = "" }: { item: GalleryItem; logo?: string; large?: boolean; className?: string }) {
  const [flipped, setFlipped] = useState(false);
  const flip = () => setFlipped((f) => !f);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={flipped}
      aria-label={flipped ? `${item.alt}: QR code shown, tap to show the text` : `${item.alt}: tap to show the QR code`}
      onClick={flip}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          flip();
        }
      }}
      className={`relative cursor-pointer [perspective:1200px] focus-visible:outline-offset-[-2px] ${className}`}
    >
      <div
        className={`relative h-full w-full transition-transform duration-500 ease-out motion-reduce:transition-none [transform-style:preserve-3d] ${flipped ? "[transform:rotateY(180deg)]" : ""}`}
      >
        <div className="absolute inset-0 [backface-visibility:hidden]" aria-hidden={flipped}>
          <QrFront item={item} large={large} />
        </div>
        <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]" aria-hidden={!flipped}>
          <QrBack item={item} logo={logo} large={large} />
        </div>
      </div>
    </div>
  );
}

/**
 * The vault: the operator's banner, then every item edge to edge in two
 * columns, then the keystone's description and attributes on the operator's
 * background. Members holding more than one keystone get a way back to all of
 * them at the very end.
 */
export function PlateVault({
  keystone,
  items,
  loading = false,
  onOpen,
  myKeystones = false,
  contained = false,
  animateGalleryEntrance = false,
  drops = [],
  newDrops = [],
  drop,
  onAllDrops,
}: {
  keystone: PlateKeystone;
  items: GalleryItem[];
  /** One drop's vault (from the Drops window): `items` are just its items and its banner replaces the keystone's. */
  drop?: MemberDrop;
  /** Back to the Drops window: with `drop`, the only button under the description. */
  onAllDrops?: () => void;
  /** The member's media drops, newest first (their items are in `items`, with `dropId`). */
  drops?: MemberDrop[];
  /** Drops to show as new: at the top of the vault, under their title, each item marked New. */
  newDrops?: string[];
  /** Access is still being confirmed or the first images are loading: only the loading mark shows. */
  loading?: boolean;
  onOpen: (i: number) => void;
  /** Show "My Keystones" (back to the member home): the member holds other keystones too. */
  myKeystones?: boolean;
  contained?: boolean;
  animateGalleryEntrance?: boolean;
}) {
  const keystoneBanner = resolveTheme(keystone).gallery.banner;
  // One drop's vault, or a member's only vault, wears that drop's banner (else the keystone's earlier one).
  const only = !drop && drops.length === 1 ? drops[0] : undefined;
  const banner = drop ?? only ? dropBanner((drop ?? only)!, keystoneBanner) ?? keystoneBanner : keystoneBanner;
  const logo = keystone.tokenImage;
  // New drops lead the vault, each under its title; everything else keeps its place.
  const indexed = items.map((item, index) => ({ item, index }));
  const fresh = drop ? [] : drops.filter((d) => newDrops.includes(d.id) && items.some((g) => g.dropId === d.id));
  const freshIds = new Set(fresh.map((d) => d.id));
  const rest = indexed.filter((e) => !e.item.dropId || !freshIds.has(e.item.dropId));
  const reduceMotion = useMotionReducedMotion();
  const fadeGallery = animateGalleryEntrance && !reduceMotion;
  return (
    <div className={`flex ${height(contained)} flex-col ${page}`} style={PLATE}>
      {/* The operator's background runs behind the whole vault, so the hairline gaps between items show it. */}
      <Backdrop keystone={keystone} className="flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
        <h1 className="sr-only">{keystone.name}</h1>
        {loading ? (
          // Description and gallery arrive together: until access is confirmed and the
          // first images are in, only the loading mark shows.
          <div className="flex flex-1 items-center justify-center py-24" aria-busy>
            <GlowBars size="lg" />
          </div>
        ) : (
          <motion.div
            className="flex flex-1 flex-col"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
          >
          <motion.div
            initial={fadeGallery ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={fadeGallery ? { duration: 0.2, ease: "easeOut" } : { duration: 0 }}
          >
            {banner?.src && (
              <div className="mb-[2px] aspect-[3/1] overflow-hidden">
                <MediaView media={banner} className="h-full w-full object-cover" />
              </div>
            )}
            {items.length === 0 ? (
              <p className="px-5 pt-10 text-[15px] text-[var(--p-slate)]">Nothing in the vault yet.</p>
            ) : (
              <>
                {/* New drops lead, their items marked New; no titles or dates around them. */}
                {fresh.map((d) => (
                  <section key={d.id} aria-label={`New: ${dropTitle(d)}`} className="mb-[2px]">
                    <VaultGrid entries={indexed.filter((e) => e.item.dropId === d.id)} logo={logo} onOpen={onOpen} fresh />
                  </section>
                ))}
                <VaultGrid entries={rest} logo={logo} onOpen={onOpen} />
              </>
            )}
          </motion.div>
          <div className={`flex-1 pt-10 ${(drop && onAllDrops) || myKeystones ? "pb-4" : "pb-[max(40px,calc(env(safe-area-inset-bottom)+24px))]"}`}>
            <Details keystone={keystone} heading="About this keystone" />
          </div>
          {/* Inside one drop, back goes to the Drops window; otherwise to My Keystones. */}
          {drop && onAllDrops ? (
            <BackArrow onClick={onAllDrops} label="Back to Drops" />
          ) : myKeystones ? (
            <BackArrow href={`/ko/${encodeURIComponent(keystone.operatorId)}`} label="Back to My Keystones" />
          ) : null}
          </motion.div>
        )}
      </div>
      </Backdrop>
    </div>
  );
}

const keyOf = (g: GalleryItem) => g.key ?? g.src;

/** A drop's name for members: its title, else "New in the vault" (or the original set's name). */
const dropTitle = (d: MemberDrop) => d.title || (d.original ? ORIGINAL_TITLE : UNTITLED_DROP);

/** The banner above a drop's vault: its own, or for the original set the keystone's. */
const dropBanner = (d: MemberDrop, keystoneBanner?: ThemeMedia) => d.banner ?? (d.original ? keystoneBanner : undefined);

/** A drop card's media: its banner, else its first photo or clip; null → the keystone's colors. */
function dropCover(d: MemberDrop, items: GalleryItem[], keystoneBanner?: ThemeMedia): ThemeMedia | null {
  const banner = dropBanner(d, keystoneBanner);
  if (banner?.src) return banner;
  const first = items.find((g) => itemDrop(g) === d.id && (galleryKind(g) === "image" || galleryKind(g) === "video"));
  return first ? { src: first.src, kind: galleryKind(first) === "video" ? "video" : "image" } : null;
}

/**
 * The Drops window: when a member can open more than one vault on a keystone
 * (the original set and each drop), they pick one here. Each drop is a card
 * of its banner (or first photo or clip), with no titles or dates, marked New
 * until they've opened it. Newest first; the original set last.
 *
 * The operator styles it in the keystone's Customize tab (theme.drops): its own
 * background (else the keystone's), card size, shape, spacing, frame and
 * shadow, a column or a sideways row, and where the cards sit.
 */
export function PlateDrops({
  keystone,
  drops,
  items,
  newDrops = [],
  onOpen,
  loading = false,
  myKeystones = false,
  contained = false,
  screen = { w: 375, h: 780 },
}: {
  keystone: PlateKeystone;
  /** Every vault the member can open, in order (memberVault). */
  drops: MemberDrop[];
  /** The whole vault, for fallback covers. */
  items: GalleryItem[];
  newDrops?: string[];
  onOpen: (id: string) => void;
  loading?: boolean;
  myKeystones?: boolean;
  contained?: boolean;
  /** Contained previews: the screen's size in px, for position shifts (a member's screen uses vw/dvh). */
  screen?: { w: number; h: number };
}) {
  const keystoneBanner = resolveTheme(keystone).gallery.banner;
  const reduceMotion = useMotionReducedMotion();
  const [a, b] = keystone.palette;
  const look = dropsStyle(keystone.theme?.drops?.style);
  const background = keystone.theme?.drops?.background ?? keystone.theme?.background?.media;
  const row = look.cardsDirection === "row";
  const shift = contained ? shiftCss(look.cardsX, look.cardsY, `${screen.w / 100}px`, `${screen.h / 100}px`) : shiftCss(look.cardsX, look.cardsY);
  const pageColor = resolveTheme(keystone).claim.style.backgroundColor;
  const dark = (!!background && look.opacity >= 50) || (!!pageColor && isDark(pageColor));
  const card: CSSProperties = {
    aspectRatio: dropAspect(look.cardShape),
    borderRadius: look.cardRadius,
    border: borderCss(look.cardBorderWidth, look.cardBorderColor),
    boxShadow: keystoneShadow(look.cardShadow),
  };
  return (
    <div
      className={`relative isolate flex ${height(contained)} flex-col ${page}`}
      style={{ ...PLATE, ...(pageColor ? { ["--p-page" as string]: pageColor } : {}), ...(dark ? ON_DARK : {}) }}
    >
      {background && (
        <div aria-hidden className="absolute inset-0 -z-10" style={{ opacity: look.opacity / 100, filter: saturationFilter(look.saturation) }}>
          <MediaView media={background} className="h-full w-full object-cover" />
          {look.dim > 0 && <div className="absolute inset-0 bg-black" style={{ opacity: look.dim / 100 }} />}
        </div>
      )}
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
        <h1 className="sr-only">{keystone.name}: drops</h1>
        {loading ? (
          <div className="flex flex-1 items-center justify-center py-24" aria-busy>
            <GlowBars size="lg" />
          </div>
        ) : (
          <motion.div
            className="flex flex-1 flex-col"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
          >
            <ul
              className={row ? "flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" : "flex flex-col items-center"}
              style={{ gap: look.cardGap, padding: look.cardPadding, scrollPaddingInline: look.cardPadding, translate: shift }}
            >
              {drops.map((d, i) => {
                const cover = dropCover(d, items, keystoneBanner);
                const fresh = newDrops.includes(d.id);
                return (
                  <motion.li
                    key={d.id}
                    // Slide up in turn when the window opens.
                    initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: "spring", visualDuration: 0.4, bounce: 0.15, delay: Math.min(i, 5) * 0.07 }}
                    className={row ? "shrink-0 snap-center" : "w-full"}
                    style={{ width: `${look.cardSize}%`, ...(row ? {} : { maxWidth: "100%" }) }}
                  >
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.015 }}
                      whileTap={{ scale: 0.97 }}
                      transition={{ type: "spring", visualDuration: 0.3, bounce: 0.25 }}
                      onClick={() => onOpen(d.id)}
                      aria-label={`Open ${dropTitle(d)}${fresh ? " (new)" : ""}`}
                      className="relative block w-full overflow-hidden focus-visible:outline-offset-2"
                      style={{ ...card, ...(cover ? {} : { background: `linear-gradient(135deg, ${a}, ${b})` }) }}
                    >
                      {cover && <MediaView media={cover} className="h-full w-full object-cover" />}
                      {fresh && <NewMark className="absolute right-3 top-3 shadow-[0_1px_4px_rgba(0,0,0,0.25)]" />}
                    </motion.button>
                  </motion.li>
                );
              })}
            </ul>
            <div className="flex-1 pt-6" />
            {myKeystones ? (
              <BackArrow href={`/ko/${encodeURIComponent(keystone.operatorId)}`} label="Back to My Keystones" />
            ) : (
              <div className="pb-[max(40px,calc(env(safe-area-inset-bottom)+24px))]" />
            )}
          </motion.div>
        )}
      </div>
    </div>
  );
}

/** The "New" mark on a fresh drop's heading and its tiles. */
function NewMark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex h-5 items-center rounded-full bg-[var(--p-ink)] px-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--p-on-ink)] ${className}`}>
      New
    </span>
  );
}

/** Vault items in rows (vaultRows), opening by their index in the whole vault. */
function VaultGrid({
  entries,
  logo,
  onOpen,
  fresh = false,
}: {
  entries: { item: GalleryItem; index: number }[];
  logo?: string;
  onOpen: (i: number) => void;
  /** Mark every tile New (a drop the member hasn't seen). */
  fresh?: boolean;
}) {
  if (!entries.length) return null;
  const list = entries.map((e) => e.item);
  return (
    <div className="flex flex-col gap-[2px]">
      {vaultRows(list).map((row) =>
        row.wide ? (
          <VaultItem key={keyOf(list[row.index])} item={list[row.index]} logo={logo} fresh={fresh} onOpen={() => onOpen(entries[row.index].index)} />
        ) : (
          // Side by side at one shared height; a lone item keeps half the width.
          <div key={keyOf(list[row.indices[0]])} className={`flex gap-[2px] ${row.indices.length === 1 ? "w-1/2" : ""}`}>
            {row.indices.map((i) => (
              <VaultItem key={keyOf(list[i])} item={list[i]} logo={logo} fresh={fresh} onOpen={() => onOpen(entries[i].index)} style={rowFlex(list[i])} />
            ))}
          </div>
        ),
      )}
    </div>
  );
}

/** One vault tile: QR cards flip in place; everything else opens the viewer. */
function VaultItem({
  item,
  logo,
  onOpen,
  fresh = false,
  className = "",
  style: sizing,
}: {
  item: GalleryItem;
  logo?: string;
  onOpen: () => void;
  fresh?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const style = sizing ?? { aspectRatio: plateAspect(item) };
  const mark = fresh && <NewMark className="pointer-events-none absolute right-2 top-2 z-10 shadow-[0_1px_4px_rgba(0,0,0,0.25)]" />;
  if (galleryKind(item) === "audio") {
    // Plays in its card; it doesn't open the viewer.
    return (
      <div className={`relative ${sizing ? "min-w-0" : "w-full"} overflow-hidden ${className}`} style={style}>
        <AudioCard item={item} />
        {mark}
      </div>
    );
  }
  if (galleryKind(item) === "qr") {
    return (
      <div className={`relative ${sizing ? "min-w-0" : "w-full"} overflow-hidden ${className}`} style={style}>
        <QrCard item={item} logo={logo} className="h-full w-full" />
        {mark}
      </div>
    );
  }
  return (
    <button
      onClick={onOpen}
      aria-label={`Open ${item.alt}${fresh ? " (new)" : ""}`}
      className={`relative block ${sizing ? "min-w-0" : "w-full"} overflow-hidden focus-visible:outline-offset-[-2px] ${className}`}
      style={style}
    >
      <PlateTile item={item} />
      {mark}
    </button>
  );
}

/** Full-bleed viewer on black: swipe between items, caption and position underneath. */
export function PlateViewer({
  items,
  index,
  onIndex,
  onClose,
  logo,
  contained = false,
}: {
  items: GalleryItem[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  /** The keystone artwork, shown in the centre of QR codes. */
  logo?: string;
  /** Fill the parent (phone previews) instead of the screen. */
  contained?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const scrollTo = (i: number, behavior: ScrollBehavior) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior });
  };

  // Open on the tapped item.
  useEffect(() => {
    scrollTo(index, "instant");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only the item in view keeps playing.
  useEffect(() => {
    track.current?.querySelectorAll<HTMLMediaElement>("video, audio").forEach((m) => {
      if (Number(m.dataset.slide) !== index) m.pause();
    });
  }, [index]);

  // Full screen: Escape closes, arrows step, the page behind doesn't scroll.
  useEffect(() => {
    if (contained) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") scrollTo(Math.min(items.length - 1, index + 1), "smooth");
      if (e.key === "ArrowLeft") scrollTo(Math.max(0, index - 1), "smooth");
    };
    const onResize = () => scrollTo(index, "instant");
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      document.body.style.overflow = prev;
    };
  }, [contained, index, items.length, onClose]);

  const item = items[index];

  return (
    <div
      className={`${contained ? "absolute" : "fixed"} inset-0 z-50 flex flex-col bg-black text-white [font-family:var(--font-plate),system-ui,sans-serif]`}
      role="dialog"
      aria-modal
      aria-label="Viewer"
    >
      <div className="flex justify-end px-5 pb-4 pt-[max(16px,env(safe-area-inset-top))]">
        <button onClick={onClose} className="text-[13px] text-white/70 hover:text-white">
          Close
        </button>
      </div>
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          const i = Math.round(el.scrollLeft / el.clientWidth);
          if (i !== index) onIndex(i);
        }}
        className="flex flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
      >
        {items.map((it, i) => (
          <div key={it.key ?? it.src} className="flex w-full shrink-0 snap-center items-center justify-center">
            <Slide item={it} index={i} active={i === index} logo={logo} />
          </div>
        ))}
      </div>
      <div className="flex items-baseline justify-between gap-4 px-5 pb-[max(32px,calc(env(safe-area-inset-bottom)+16px))] pt-4 text-[13px]">
        <span className="truncate">{item?.alt}</span>
        <span className="shrink-0 tabular-nums text-white/55">
          {index + 1} of {items.length}
        </span>
      </div>
    </div>
  );
}

function Slide({ item, index, active, logo }: { item: GalleryItem; index: number; active: boolean; logo?: string }) {
  const kind = galleryKind(item);
  if (kind === "video") {
    return <video data-slide={index} src={item.src} controls playsInline preload={active ? "auto" : "metadata"} className="max-h-full w-full" />;
  }
  if (kind === "audio") {
    return (
      <div className="w-full px-5">
        <Wave className="mb-6 h-10 w-10 text-white/60" />
        <p className="mb-4 text-[20px] font-semibold">{item.alt}</p>
        <audio data-slide={index} src={item.src} controls className="w-full" />
      </div>
    );
  }
  if (kind === "qr") {
    return (
      <div className="w-full px-8" style={PLATE}>
        <QrCard item={item} logo={logo} large className="mx-auto aspect-square w-full max-w-[420px] text-[var(--p-ink)]" />
      </div>
    );
  }
  return <img src={item.src} alt={item.alt} draggable={false} className="max-h-full w-full object-contain" />;
}

/** A tiny QR glyph: three corner squares and a dot. */
function QrMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <rect x="3.5" y="3.5" width="6" height="6" rx="1.5" />
      <rect x="14.5" y="3.5" width="6" height="6" rx="1.5" />
      <rect x="3.5" y="14.5" width="6" height="6" rx="1.5" />
      <rect x="15" y="15" width="2.5" height="2.5" rx="0.6" fill="currentColor" stroke="none" />
      <rect x="18.5" y="18.5" width="2" height="2" rx="0.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Wave({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The member screens' back control: an arrow at the bottom right, within thumb
 * reach and sticky so it stays put while the page scrolls. No fill or border;
 * a larger, heavier arrow with a soft dark glow so it reads on any background.
 */
function BackArrow({ href, onClick, label }: { href?: string; onClick?: () => void; label: string }) {
  const arrow = (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className="h-8 w-8 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.55))_drop-shadow(0_4px_14px_rgba(0,0,0,0.45))] transition-transform duration-150 group-hover:-translate-x-0.5 motion-reduce:transition-none"><path d="m12 5-7 7 7 7M5 12h14" /></svg>
  );
  const cls = "group pointer-events-auto flex h-12 w-12 items-center justify-center text-[var(--p-ink)] hover:no-underline focus-visible:outline-offset-2";
  return (
    <div className="pointer-events-none sticky bottom-0 mt-auto flex justify-end px-4 pb-[max(20px,calc(env(safe-area-inset-bottom)+12px))]">
      {href ? (
        <Link href={href} aria-label={label} className={cls}>{arrow}</Link>
      ) : (
        <button type="button" onClick={onClick} aria-label={label} className={cls}>{arrow}</button>
      )}
    </div>
  );
}

// ── Member home ──────────────────────────────────────────────────

/** Soft lift under each keystone on the member home. */

/**
 * One keystone on the member home, at its artwork's own shape. Until the image
 * loads it holds a 4:5 frame (the usual keystone shape), so there's never an
 * empty, zero-height tile showing only its shadow.
 */
function HomeTile({ keystone: k, index = 0, frame }: { keystone: MemberKeystone; index?: number; /** Shadow, border and radius (operator setting). */ frame: CSSProperties }) {
  const [ratio, setRatio] = useState<number | null>(null);
  return (
    <Link
      href={`/x/${k.slug}/gallery`}
      title={k.name}
      aria-label={k.name}
      className="tap-bump block overflow-hidden focus-visible:outline-offset-2"
      style={{
        ...frame,
        // Bumps take turns down the column.
        animationDelay: `${(index % 6) * 0.25}s`,
        aspectRatio: k.tokenImage ? (ratio ?? 4 / 5) : 1,
        background: `linear-gradient(135deg, ${k.palette[0]}, ${k.palette[1]})`,
      }}
    >
      {k.tokenImage && (
        <img
          src={k.tokenImage}
          alt=""
          className="block h-full w-full object-cover"
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (w && h) setRatio(w / h);
          }}
        />
      )}
    </Link>
  );
}

/**
 * The member home: claimed keystones at their artwork's own shape, one
 * centred column with space around them, each lifted by a soft shadow. Each opens its
 * vault. Signed out, one sentence and Sign in.
 */
export function PlateHome({
  state,
  keystones,
  error,
  onSignIn,
  contained = false,
  background,
  backHref,
  look,
}: {
  state: "loading" | "signed-out" | "ready";
  keystones: MemberKeystone[];
  error?: string | null;
  onSignIn?: () => void;
  contained?: boolean;
  background?: ThemeMedia;
  backHref?: string;
  /** The operator's My Keystones styling; missing → standard look. */
  look?: KeystonesStyle;
}) {
  const reduceMotion = useMotionReducedMotion();
  const style = keystonesStyle(look);
  const row = style.keystonesDirection === "row";
  const shift = shiftCss(style.keystonesX, style.keystonesY, contained ? "1cqw" : "1vw", contained ? "1cqh" : "1dvh");
  const frame: CSSProperties = {
    boxShadow: keystoneShadow(style.keystoneShadow),
    border: borderCss(style.keystoneBorderWidth, style.keystoneBorderColor),
    borderRadius: style.keystoneRadius,
  };

  return (
    <div className={`relative isolate flex ${height(contained)} flex-col ${page}`} style={{ ...PLATE, ...(background ? ON_DARK : {}), ...(contained ? { containerType: "size" } : {}) }}>
      <MemberBackground media={background} saturation={style.saturation} opacity={style.opacity} dim={style.dim} />
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
        <header className="flex min-h-16 items-center justify-between gap-4 px-4 pb-4 pt-[max(16px,env(safe-area-inset-top))]">
          <h1 className="sr-only">My Keystones</h1>
        </header>
        {state === "signed-out" ? (
          <div className="mt-auto px-5 pb-[max(40px,calc(env(safe-area-inset-bottom)+24px))]">
            <p className="mb-2 text-[28px] font-semibold leading-[1.1] tracking-[-0.02em]">Hold your phone to your item.</p>
            <p className="mb-8 max-w-[34ch] text-[15px] leading-[1.6] text-[var(--p-slate)]">
              That secures its keystone. If you already hold one, sign in to see it.
            </p>
            <InkButton onClick={onSignIn}>Sign in</InkButton>
          </div>
        ) : error ? (
          <p className="px-5 pt-16 text-[15px] leading-[1.6] text-[var(--p-alert)]">{error}</p>
        ) : state === "loading" ? (
          <div className="flex flex-1 items-center justify-center pb-16" aria-busy>
            <GlowBars size="lg" />
          </div>
        ) : keystones.length === 0 ? (
          <p className="px-5 pt-16 text-[15px] leading-[1.6] text-[var(--p-slate)]">
            Nothing here yet. Hold your phone to an item to secure its keystone.
          </p>
        ) : (
          // Column (standard): centred, one under another. Row: side by side, centred
          // vertically, scrolling sideways when they don't fit. Either shifts by the
          // operator's X/Y (% of the screen, or of the frame when contained).
          <div
            className={
              row
                ? "mx-auto my-auto flex w-fit max-w-full snap-x snap-mandatory flex-row items-start gap-6 overflow-x-auto px-6 pb-[max(56px,calc(env(safe-area-inset-bottom)+40px))] pt-2 [scrollbar-width:none]"
                : "mx-auto flex w-full flex-col gap-8 px-4 pb-[max(40px,calc(env(safe-area-inset-bottom)+24px))]"
            }
            style={{ ...(row ? {} : { maxWidth: style.keystoneSize + 32 }), translate: shift }}
          >
            {keystones.map((k, index) => (
              <motion.div
                key={k.slug}
                // Settles in one after another; lifts on hover, presses on tap.
                initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                whileHover={{ scale: 1.025 }}
                whileTap={{ scale: 0.96 }}
                transition={{ type: "spring", visualDuration: 0.4, bounce: 0.2, delay: Math.min(index, 5) * 0.06 }}
                className={row ? "shrink-0 snap-center" : undefined}
                style={row ? { width: style.keystoneSize } : undefined}
              >
                <HomeTile keystone={k} index={index} frame={frame} />
              </motion.div>
            ))}
          </div>
        )}
        {backHref && <BackArrow href={backHref} label="Back to Operators" />}
      </div>
    </div>
  );
}
