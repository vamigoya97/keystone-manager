"use client";

/* eslint-disable @next/next/no-img-element */
import GlowBars from "@/components/GlowBars";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { galleryKind, type GalleryItem, type MemberDrop, type PublicKeystone, type ThemeMedia } from "@/lib/keystones";
import { ORIGINAL_TITLE, UNTITLED_DROP, itemDrop } from "@/lib/drops";
import { KIND_LABEL, formatDuration, isDarkColor, itemTitle } from "@/lib/gallery";
import { mediaUrl, resolveLook, resolveTheme } from "@/lib/theme";
import { motion, useReducedMotion as useMotionReducedMotion } from "motion/react";
import Link from "next/link";
import type { AccessStatus } from "@/lib/useAccess";
import type { MemberKeystone } from "./member";
import TokenCard from "./TokenCard";
import KeystoneOrb, { OrbSlider, type OrbStage } from "./KeystoneOrb";
import ArchClaim from "./ArchClaim";
import Dial, { type RingLook } from "./Dial";
import QrCode from "./QrCode";
import RichText from "./RichText";
import StatusBand from "./StatusBand";
import MemberBackground from "./MemberBackground";
import AudioCard, { AudioNote } from "./AudioCard";
import { dropAspect, dropsStyle, keystoneLook, keystoneShadow, keystonesStyle, ringCss, ringOutline, saturationFilter, shiftCss, type KeystonesStyle } from "@/lib/appearance";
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

export const isDark = isDarkColor;

/**
 * A member screen's colors (every screen's Background → Color and Text → Color):
 * the page color, light ink whenever the page reads dark (a dark color, or
 * media shown at half opacity or more), and the operator's text color on top.
 */
export function pageColors({ color, text, media, opacity = 100, dark: alwaysDark = false }: { color?: string; text?: string; media?: boolean; opacity?: number; dark?: boolean }): CSSProperties {
  const dark = color ? isDark(color) || (!!media && opacity >= 50) : alwaysDark || (!!media && opacity >= 50);
  return {
    ...(color ? { ["--p-page" as string]: color } : {}),
    ...(dark ? ON_DARK : {}),
    ...(text ? { ["--p-ink" as string]: text } : {}),
  };
}

/**
 * The operator's background (Customize → Background) for everything under the
 * media: a color, and optionally an image or looping video dimmed beneath the
 * text. Ink flips to light whenever the background is dark. The artwork and
 * gallery themselves are never covered.
 */
function Backdrop({
  keystone,
  children,
  className = "",
  own,
}: {
  keystone: PlateKeystone;
  children: ReactNode;
  className?: string;
  /** A screen's own background (a drop's vault): its media and color replace the claim screen's; a color alone gives a solid page. */
  own?: { media?: ThemeMedia; color?: string; opacity?: number; saturation?: number; dim?: number };
}) {
  const claimStyle = resolveTheme(keystone).claim.style;
  const color = own?.color;
  const media = own?.media ?? (color ? undefined : keystone.theme?.background?.media);
  const style = own?.media
    ? { ...claimStyle, opacity: own.opacity ?? 100, saturation: own.saturation ?? 100, dim: own.dim ?? 0 }
    : claimStyle;
  // Faint media (low opacity) leaves the color in charge of the ink.
  const vars = pageColors({ color: color ?? style.backgroundColor, text: style.text.color, media: !!media, opacity: style.opacity });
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

// Month Day, Year: "November 14, 2026".
const dayFmt = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const day = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`));

/** The contract's attributes, in the order they're written on chain, as people read them. */
function attributes(k: PlateKeystone): [string, string][] {
  const rows: [string, string][] = [];
  if (k.location) rows.push(["Location", k.location]);
  // Each date on its own row.
  if (k.startDate) rows.push(["Start Date", day(k.startDate)]);
  if (k.endDate) rows.push(["End Date", day(k.endDate)]);
  for (const t of k.traits ?? []) rows.push([t.key, t.value]);
  return rows;
}

/** Ink in one color: text in it, labels and rules as lighter shades of it. */
function inkVars(color?: string): CSSProperties | undefined {
  if (!color) return undefined;
  return {
    color,
    ["--p-ink" as string]: color,
    ["--p-slate" as string]: `color-mix(in srgb, ${color} 66%, transparent)`,
    ["--p-rule" as string]: `color-mix(in srgb, ${color} 22%, transparent)`,
  };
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
  control = "dial",
  dialLook,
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
   * press when the diamond is tapped.
   */
  motion?: boolean;
  /** The claim control: the Dial (live, components/nfc/Dial.tsx); the Frost arch and the earlier orb stay in the lab to compare. */
  control?: "orb" | "arch" | "dial";
  /** How the dial's ring is drawn (design lab); missing → the live look. */
  dialLook?: RingLook;
}) {
  const [press, setPress] = useState(0);
  const t = resolveTheme(keystone).claim;
  const art = t.style.artwork;
  // Corners, shadow and dial: the keystone's look, the same on every page.
  const look = resolveLook(keystone.theme);
  const artworkFrame: CSSProperties = {
    width: `${art.size}%`,
    // Layout → X/Y: % of the screen (of the preview's frame when contained).
    translate: shiftCss(art.x, art.y, contained ? "1cqw" : "1vw", contained ? "1cqh" : "1dvh"),
    borderRadius: look.radius || undefined,
    boxShadow: look.shadow ? keystoneShadow(look.shadow) : undefined,
  };
  // Once Privy reports success the screen moves on at once: no lingering "Signing in…" while access is checked.
  const vaulting = phase === "minting" || phase === "minted" || (securing && signedIn);
  const loggingIn = securing && !vaulting;
  const forging = loggingIn || phase === "minting";
  const forged = phase === "minted";
  const holder = status === "holder" && !forging && !forged;
  // Minted and access confirmed: the vault waits for the member to slide the orb in.
  const enterable = holder || (forged && status === "holder");
  const ready = !holder && !forging && !forged && status !== "revoked" && status !== "loading" && access === "chip";

  let statusText: string | undefined;
  if (access === "verifying") statusText = t.verifying;
  else if (loggingIn) statusText = t.login;
  else if (enterable) statusText = `${t.enterButton}: slide the orb to the right.`;
  else if (vaulting) statusText = t.vault;
  else if (status === "revoked") statusText = "Your access to this keystone was revoked.";
  else if (access === "failed") statusText = `${error || t.failed}. Hold your phone to the item again.`;
  else if (phase === "error") statusText = `${error ?? "Forging didn't finish."} Tap the orb to retry.`;
  else if (ready) statusText = "Aligned. Tap the orb to secure this keystone and open the vault.";
  else if (status === "holder") statusText = "You hold this keystone.";
  else if (access === null) statusText = "Hold your phone to the item to secure this keystone.";

  // The arch: the same states in words that don't mention the orb, shown under the arch.
  const archFailed = access === "failed" || status === "revoked" || phase === "error";
  let archText: string | undefined;
  if (access === "verifying") archText = t.verifying;
  else if (loggingIn) archText = t.login;
  // A word or two: the plate under the arch has two short lines.
  else if (enterable) archText = "Hold to enter";
  else if (vaulting) archText = t.vault;
  else if (status === "revoked") archText = "Revoked";
  else if (access === "failed") archText = "Tap again";
  else if (phase === "error") archText = "Tap to retry";
  else if (ready) archText = "Tap keystone";
  else if (status === "holder") archText = "Yours";
  else if (access === null) archText = "Tap item";

  // Dial trial: Victor's wording, on the artwork's bottom edge.
  const dialFailedStep: 0 | 2 | undefined = access === "failed" || status === "revoked" ? 0 : phase === "error" ? 2 : undefined;
  let dialText: string | undefined;
  if (access === "verifying") dialText = "Checking item…";
  else if (loggingIn) dialText = "Signing in…";
  else if (enterable) dialText = "Hold to Enter";
  else if (vaulting) dialText = "Aligning…";
  else if (status === "revoked") dialText = "Access revoked";
  else if (access === "failed") dialText = "Couldn't verify · Tap the item again";
  else if (phase === "error") dialText = "Didn't finish · Tap to retry";
  else if (ready) dialText = "Tap to sign in";
  else if (status === "holder") dialText = "Yours";
  else if (access === null) dialText = "Tap the item";

  const reducedMotion = useReducedMotion();
  const aligning = access === "verifying" || (access === "chip" && status === "loading" && !vaulting);
  const action = aligning ? undefined : holder ? onEnter : ready ? onClaim : undefined;
  const aligned = !aligning && (holder || (access === "chip" && status !== "revoked"));
  const busy = aligning || loggingIn || (vaulting && !enterable);
  const label = holder ? t.enterButton : t.claimButton;
  const orbStage: OrbStage = enterable
    ? "enter"
    : vaulting
      ? "forging"
      : loggingIn
        ? "signing"
        : ready || phase === "error"
          ? "ready"
          : aligning
            ? "aligning"
            : "idle";

  function activateDiamond() {
    if (motionSet && !reducedMotion) setPress((n) => n + 1);
    action?.();
  }

  const artworkContent = motionSet ? (
    <MotionArtwork
      keystone={keystone}
      developed={access === "chip" || status === "holder" || forging || forged}
      checking={access === "verifying"}
      pressKey={press}
    />
  ) : (
    <TokenCard keystone={keystone} />
  );

  return (
    <div className={`flex ${height(contained)} flex-col ${page}`} style={PLATE}>
      <StatusBand contained={contained} />
      {/* The media alone carries the claim; the name, description and attributes wait in the vault. */}
      <Backdrop keystone={keystone} className="flex flex-1 flex-col">
        <h1 className="sr-only">{keystone.name}</h1>
        <div role="status" className="sr-only">{control === "arch" ? archText : control === "dial" ? dialText : statusText}</div>
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center">
          <motion.div
            initial={false}
            animate={{ opacity: aligning ? 0.65 : 1, y: aligning && !reducedMotion ? 5 : 0 }}
            transition={{ duration: aligned && !reducedMotion ? 0.22 : 0, ease: "easeOut" }}
          >
            {/* Customize → Keystone: width, corners, border and shadow. Standard is full width and flat. */}
            {control === "dial" ? (
              <Dial
                stage={orbStage}
                failedStep={dialFailedStep}
                look={dialLook}
                ring={look}
                message={dialText}
                label={enterable ? t.enterButton : t.claimButton}
                radius={look.radius}
                style={{ width: artworkFrame.width, translate: artworkFrame.translate }}
                onActivate={action}
                onEnter={onEnter}
              >
                <div className="overflow-hidden" style={{ ...artworkFrame, width: "100%", translate: undefined }}>{artworkContent}</div>
              </Dial>
            ) : (
              <div className="mx-auto overflow-hidden" style={artworkFrame}>{artworkContent}</div>
            )}
          </motion.div>
        </div>
        {control === "dial" ? null : control === "arch" ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center pb-[max(20px,calc(env(safe-area-inset-bottom)+12px))]">
            <ArchClaim stage={orbStage} failed={archFailed} message={archText} seatingMessage={t.vault} label={enterable ? t.enterButton : t.claimButton} onActivate={action} onEnter={onEnter} />
          </div>
        ) : (
        <>
        {/* The orb, bottom left: solid while aligning, dashed once signed in, then slid to the right to enter. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-xl items-center gap-3 pr-5 pl-[max(12px,env(safe-area-inset-left))] pb-[max(24px,calc(env(safe-area-inset-bottom)+16px))]">
          {enterable ? (
            <OrbSlider label={t.enterButton} onEnter={onEnter} />
          ) : (
            <>
              <button
                type="button"
                disabled={!action}
                aria-label={busy ? statusText ?? t.verifying : label}
                aria-busy={busy}
                onClick={(e) => { e.currentTarget.dataset.tapCueStopped = "true"; activateDiamond(); }}
                data-tap-cue-stopped={!action || busy ? "true" : undefined}
                className={`tap-cue tap-cue-ripple pointer-events-auto relative grid size-16 shrink-0 place-items-center rounded-full bg-transparent text-[var(--p-ink)] enabled:cursor-pointer enabled:active:opacity-80 focus-visible:outline-offset-2`}
              >
                <KeystoneOrb stage={orbStage} />
              </button>
            </>
          )}
        </div>
        </>
        )}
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
export function PlateTile({ item, logo, play = false }: { item: GalleryItem; logo?: string; /** Clips play silently on a loop while on screen (the member vault). */ play?: boolean }) {
  const kind = galleryKind(item);
  if (kind === "video") {
    return (
      <>
        {play ? (
          <PreviewClip src={item.src} />
        ) : (
          <video src={`${item.src}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
        )}
        <span className="absolute bottom-2 left-2 text-[11px] font-medium text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">
          {formatDuration(item.duration) || "Clip"}
        </span>
      </>
    );
  }
  if (kind === "audio") return <AudioNote item={item} />;
  if (kind === "qr") return <QrFront item={item} />;
  return <img src={item.src} alt={itemTitle(item) || "Photo"} loading="lazy" className="h-full w-full object-cover" />;
}

/**
 * A clip's tile in the vault: silent and looping as a preview, playing only while
 * it's on screen (and not at all with reduced motion, where it shows its first frame).
 */
function PreviewClip({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    const v = ref.current;
    if (!v || reduceMotion) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.25 }
    );
    io.observe(v);
    return () => io.disconnect();
  }, [reduceMotion]);
  return (
    <video
      ref={ref}
      src={reduceMotion ? `${src}#t=0.1` : src}
      muted
      loop
      playsInline
      preload="metadata"
      disablePictureInPicture
      aria-hidden
      className="pointer-events-none h-full w-full object-cover"
    />
  );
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
  // The operator's look: text size (% of standard) and background, with ink that reads on it.
  const scale = (item.qrCard?.textSize ?? 100) / 100;
  const bg = item.qrCard?.background;
  const px = (n: number) => `${Math.round(n * scale * 10) / 10}px`;
  const look: CSSProperties = bg
    ? { background: bg, ...(isDark(bg) ? ON_DARK : { ["--p-ink" as string]: "#161616", ["--p-slate" as string]: "#66665F" }), color: "var(--p-ink)" }
    : {};
  return (
    <div className={`flex h-full w-full flex-col bg-[var(--p-raised)] text-left ${large ? "p-7" : "p-4"}`} style={look}>
      <span className={`font-semibold leading-snug tracking-[-0.01em] ${large ? "" : "line-clamp-2"}`} style={{ fontSize: px(large ? 22 : 15) }}>
        {item.alt}
      </span>
      {front?.kind === "rich" ? (
        <RichText source={front.rich} className={`mt-2 leading-[1.5] text-[var(--p-slate)] ${large ? "" : "line-clamp-4"}`} style={{ fontSize: px(large ? 15 : 12) }} />
      ) : (
        item.text && (
          <span className={`mt-2 whitespace-pre-line leading-[1.5] text-[var(--p-slate)] ${large ? "" : "line-clamp-4"}`} style={{ fontSize: px(large ? 15 : 12) }}>
            {item.text}
          </span>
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
  // The drop's own vault look (one drop's vault, or a member's only one).
  const vaultLook = (drop ?? only)?.look ?? {};
  return (
    <div className={`flex ${height(contained)} flex-col ${page}`} style={PLATE}>
      <StatusBand contained={contained} />
      {/* The operator's background runs behind the whole vault, so the hairline gaps between items show it. */}
      <Backdrop keystone={keystone} own={{ media: vaultLook.background, color: vaultLook.backgroundColor, opacity: vaultLook.opacity, saturation: vaultLook.saturation, dim: vaultLook.dim }} className="flex flex-1 flex-col">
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
                {/* New drops lead; no titles, dates or marks around them. */}
                {fresh.map((d) => (
                  <section key={d.id} aria-label={`New: ${dropTitle(d)}`} className="mb-[2px]">
                    <VaultGrid entries={indexed.filter((e) => e.item.dropId === d.id)} logo={logo} onOpen={onOpen} fresh />
                  </section>
                ))}
                <VaultGrid entries={rest} logo={logo} onOpen={onOpen} />
              </>
            )}
          </motion.div>
          {/* The description and attributes, in the vault's description color when set. */}
          <div className="flex-1 pb-4 pt-10" style={inkVars(vaultLook.textColor)}>
            <Details keystone={keystone} />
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
  // Its own page color, else the claim screen's.
  const pageColor = look.backgroundColor || resolveTheme(keystone).claim.style.backgroundColor;
  const card: CSSProperties = {
    aspectRatio: dropAspect(look.cardShape),
    borderRadius: look.cardRadius,
    // The dial (Customize → Drops Window → Dial), drawn on the card so it moves with it.
    ...ringOutline(look, keystoneShadow(look.cardShadow)),
  };
  return (
    <div
      className={`relative isolate flex ${height(contained)} flex-col ${page}`}
      style={{ ...PLATE, ...pageColors({ color: pageColor, text: look.textColor, media: !!background, opacity: look.opacity }) }}
    >
      {background && (
        <div aria-hidden className="absolute inset-0 -z-10" style={{ opacity: look.opacity / 100, filter: saturationFilter(look.saturation) }}>
          <MediaView media={background} className="h-full w-full object-cover" />
          {look.dim > 0 && <div className="absolute inset-0 bg-black" style={{ opacity: look.dim / 100 }} />}
        </div>
      )}
      <StatusBand contained={contained} />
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
                      onClick={(e) => { e.currentTarget.dataset.tapCueStopped = "true"; onOpen(d.id); }}
                      aria-label={`Open ${dropTitle(d)}${fresh ? " (new)" : ""}`}
                      className="tap-cue relative block w-full overflow-hidden focus-visible:outline-offset-2"
                      style={{
                        ...card,
                        ...(cover ? {} : { background: `linear-gradient(135deg, ${a}, ${b})` }),
                        // Cards bounce in turn, never together: each gets its own slot in the 3.2s cue (two alternate).
                        animationDelay: `${((i % 4) * 3.2) / Math.min(drops.length, 4)}s`,
                      }}
                    >
                      {cover && <MediaView media={cover} className="h-full w-full object-cover" />}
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
  if (galleryKind(item) === "audio") {
    // Plays in its card; it doesn't open the viewer.
    return (
      <div className={`relative ${sizing ? "min-w-0" : "w-full"} overflow-hidden ${className}`} style={style}>
        <AudioCard item={item} />
      </div>
    );
  }
  if (galleryKind(item) === "qr") {
    return (
      <div className={`relative ${sizing ? "min-w-0" : "w-full"} overflow-hidden ${className}`} style={style}>
        <QrCard item={item} logo={logo} className="h-full w-full" />
      </div>
    );
  }
  return (
    <button
      onClick={onOpen}
      aria-label={`Open ${itemTitle(item) || KIND_LABEL[galleryKind(item)].toLowerCase()}${fresh ? " (new)" : ""}`}
      className={`relative block ${sizing ? "min-w-0" : "w-full"} overflow-hidden focus-visible:outline-offset-[-2px] ${className}`}
      style={style}
    >
      <PlateTile item={item} play />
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
      <div className="flex items-baseline justify-between gap-4 px-5 pb-4 pt-[max(16px,env(safe-area-inset-top))] text-[13px]">
        <span className="tabular-nums text-white/55">
          {index + 1} of {items.length}
        </span>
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
      <div className="flex min-h-[1lh] items-baseline px-5 pb-[max(32px,calc(env(safe-area-inset-bottom)+16px))] pt-4 text-[13px]">
        {/* The title, if the operator gave one: never the file name. Audio notes carry theirs in the card. */}
        <span className="truncate">{item && galleryKind(item) !== "audio" ? itemTitle(item) : ""}</span>
      </div>
    </div>
  );
}

function Slide({ item, index, active, logo }: { item: GalleryItem; index: number; active: boolean; logo?: string }) {
  const kind = galleryKind(item);
  if (kind === "video") {
    return <video data-slide={index} src={item.src} controls playsInline preload={active ? "auto" : "metadata"} className="h-full w-full bg-black object-contain" />;
  }
  if (kind === "audio") {
    // The same player as in the gallery (play button, waveform, time), full width.
    return (
      <div className="w-full px-5" style={PLATE}>
        <div className="mx-auto aspect-[8/3] w-full max-w-[560px] overflow-hidden text-[var(--p-ink)]">
          <AudioCard item={{ ...item, wide: true }} />
        </div>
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
  return <img src={item.src} alt={itemTitle(item) || "Photo"} draggable={false} className="max-h-full w-full object-contain" />;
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

/**
 * The member screens' back control: an arrow at the bottom right, within thumb
 * reach and sticky so it stays put while the page scrolls. No fill or border;
 * a larger, heavier arrow with a soft dark glow so it reads on any background.
 */
function BackArrow({ href, onClick, label, flush = false }: {
  /** Sits right under what's above it, instead of taking the free space. */
  flush?: boolean;
  href?: string;
  onClick?: () => void;
  label: string;
}) {
  const arrow = (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className="h-8 w-8 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.55))_drop-shadow(0_4px_14px_rgba(0,0,0,0.45))] transition-transform duration-150 group-hover:-translate-x-0.5 motion-reduce:transition-none"><path d="m12 5-7 7 7 7M5 12h14" /></svg>
  );
  const cls = "group pointer-events-auto flex h-12 w-12 items-center justify-center text-[var(--p-ink)] hover:no-underline focus-visible:outline-offset-2";
  return (
    <div className={`pointer-events-none sticky bottom-0 ${flush ? "" : "mt-auto"} flex items-center justify-end px-4 pb-[max(20px,calc(env(safe-area-inset-bottom)+12px))]`}>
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
function HomeTile({ keystone: k, index = 0 }: { keystone: MemberKeystone; index?: number }) {
  const [ratio, setRatio] = useState<number | null>(null);
  // The keystone's own look (Customize → Keystone), as on its claim screen.
  const look = keystoneLook(k.look);
  const frame: CSSProperties = { boxShadow: keystoneShadow(look.shadow), borderRadius: look.radius };
  const ring = ringCss(look);
  return (
    // The tap bump moves the tile and its ring together.
    <div className="tap-cue relative" style={{ animationDelay: `${(index % 6) * 0.25}s` }}>
      <Link
        href={`/x/${k.slug}/gallery`}
        title={k.name}
        aria-label={k.name}
        onClick={(e) => { if (e.currentTarget.parentElement) e.currentTarget.parentElement.dataset.tapCueStopped = "true"; }}
        className="relative block overflow-hidden focus-visible:outline-offset-2"
        style={{
          ...frame,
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
      {/* The keystone's dial: a quiet line around every aligned keystone. */}
      {ring && <span aria-hidden="true" className="pointer-events-none absolute" style={ring} />}
    </div>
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
  account,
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
  /** Who is signed in (AccountLine), at the foot once loaded. */
  account?: React.ReactNode;
}) {
  const reduceMotion = useMotionReducedMotion();
  const style = keystonesStyle(look);
  const row = style.keystonesDirection === "row";
  const shift = shiftCss(style.keystonesX, style.keystonesY, contained ? "1cqw" : "1vw", contained ? "1cqh" : "1dvh");

  return (
    <div
      className={`relative isolate flex ${height(contained)} flex-col ${page}`}
      style={{ ...PLATE, ...pageColors({ color: style.backgroundColor, text: style.textColor, media: !!background, opacity: style.opacity, dark: !!background }), ...(contained ? { containerType: "size" } : {}) }}
    >
      <MemberBackground media={background} saturation={style.saturation} opacity={style.opacity} dim={style.dim} />
      <StatusBand contained={contained} />
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
        <header className="flex min-h-16 items-center justify-between gap-4 px-4 pb-4 pt-4">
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
                ? "mx-auto my-auto flex w-fit max-w-full snap-x snap-mandatory flex-row items-start overflow-x-auto pb-[max(56px,calc(env(safe-area-inset-bottom)+40px))] pt-2 [scrollbar-width:none]"
                : "mx-auto flex w-full flex-col pb-[max(40px,calc(env(safe-area-inset-bottom)+24px))]"
            }
            style={{
              gap: style.keystonesGap,
              paddingInline: style.keystonesPadding,
              ...(row ? { scrollPaddingInline: style.keystonesPadding } : { maxWidth: style.keystoneSize + style.keystonesPadding * 2 }),
              translate: shift,
            }}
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
                <HomeTile keystone={k} index={index} />
              </motion.div>
            ))}
          </div>
        )}
        {account && state === "ready" && (
          // A row of keystones centres itself in the space left, so there the line just follows it.
          <div className={`${row && !backHref ? "" : "mt-auto"} pt-4 ${backHref ? "" : "pb-[max(20px,calc(env(safe-area-inset-bottom)+12px))]"}`}>
            {/* Over a picture or video the line gets its own dark glass, so it reads on any of them. */}
            <div
              className={background ? "mx-auto w-fit max-w-[calc(100%-32px)] rounded-[18px] bg-black/55 py-2 backdrop-blur-md" : undefined}
              style={background ? ({ "--p-ink": "#fff", "--p-slate": "rgb(255 255 255 / 0.85)", "--p-alert": "#f0a595" } as React.CSSProperties) : undefined}
            >
              {account}
            </div>
          </div>
        )}
        {backHref && <BackArrow href={backHref} label="Back to Operators" flush={!!account && state === "ready"} />}
      </div>
    </div>
  );
}
