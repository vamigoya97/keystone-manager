import type { ArtworkPosition, ClaimStyle, Keystone, KeystoneTheme, ThemeMedia, VaultLook } from "./keystones";
import { RING_STANDARD, ringFields, sanitizeDropsStyle, sanitizeRing, type RingFields } from "./appearance";

/** The claim screen's standard dial: the hug + light halo line, brighter than on My Keystones because it carries the steps. */
export const CLAIM_RING_STANDARD: RingFields = { ...RING_STANDARD, ringOpacity: 80 };

/**
 * Resolving and validating operator customization. Client-safe: the
 * Customize tab and the member pages share these.
 *
 * Operators customize with media (image, GIF or short video on public IPFS)
 * and the claim screen's styling within CLAIM_LIMITS. Anything else uses the
 * standard copy, animations and layout below.
 */

export const MEDIA_MAX_BYTES = 20 * 1024 * 1024;
export const VIDEO_MAX_SECONDS = 15;
export const MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm"];

/** Ranges for the claim screen's styling (Customize tab sliders; the server clamps to these). */
export const CLAIM_LIMITS = {
  size: { min: 25, max: 100 },
  radius: { min: 0, max: 48 },
  borderWidth: { min: 0, max: 12 },
  shadow: { min: 0, max: 100 },
  opacity: { min: 0, max: 100 },
  saturation: { min: 0, max: 200 },
  textSize: { min: 12, max: 20 },
  dim: { min: 0, max: 100 },
  x: { min: -40, max: 40 },
  y: { min: -35, max: 35 },
};

/**
 * The claim's wording, the same for every keystone (operators can't change it):
 * a word or two, to fit the two short lines under the arch. i the chip is read
 * (aligning), ii tap to secure, iii sign in (only when signed out), iv forging.
 */
const DEFAULT_COPY = {
  aligning: "Aligning…",
  failed: "Not aligned",
  secure: "Secure keystone",
  login: "Signing in…",
  vault: "Forging…",
};

/** The claim screen's styling with defaults filled in. */
export function claimStyle(c: ClaimStyle = {}) {
  const a = c.artwork ?? {};
  return {
    backgroundColor: c.backgroundColor,
    dim: c.dim ?? 0,
    opacity: c.opacity ?? 100,
    saturation: c.saturation ?? 100,
    artwork: {
      size: a.size ?? 50,
      position: a.position ?? ("center" as ArtworkPosition),
      x: a.x ?? 0,
      y: a.y ?? 0,
      radius: a.radius ?? 0,
      borderWidth: a.borderWidth ?? 0,
      borderColor: a.borderColor ?? "#FFFFFF",
      // None by default: the claim screen has always shown the artwork flat. Older true/false saves read as 50/0.
      shadow: typeof a.shadow === "number" ? a.shadow : a.shadow ? 50 : 0,
    },
    text: { size: c.text?.size ?? 14, color: c.text?.color, align: c.text?.align ?? "center" },
    dial: ringFields(c.dial, CLAIM_RING_STANDARD),
    alerts: { color: c.alerts?.color, background: c.alerts?.background },
  };
}

type Named = Pick<Keystone, "name" | "description" | "theme">;

/** The operator's media and styling plus the standard wording for the member screens. */
export function resolveTheme(exp: Named) {
  const t: KeystoneTheme = exp.theme ?? {};
  return {
    background: { media: t.background?.media },
    claim: {
      style: claimStyle(t.claim),
      verifying: DEFAULT_COPY.aligning,
      failed: DEFAULT_COPY.failed,
      /** ii Aligned: tap to secure (the control's accessible name). */
      claimButton: DEFAULT_COPY.secure,
      /** iii While Privy sign-in is open (skipped when already signed in). */
      login: DEFAULT_COPY.login,
      /** iv While forging, until the vault can be entered. */
      vault: DEFAULT_COPY.vault,
      enterButton: "Enter the vault",
    },
    gallery: {
      banner: t.gallery?.banner,
    },
  };
}


// ── Validation (server applies this to anything an operator saves) ───────

/** Only https URLs or ipfs:// are accepted for media. */
export function sanitizeMedia(v: unknown): ThemeMedia | undefined {
  if (!v || typeof v !== "object") return undefined;
  const m = v as Record<string, unknown>;
  const src = typeof m.src === "string" ? m.src : "";
  if (!/^(https:\/\/|ipfs:\/\/)[^\s"'<>]+$/.test(src) || src.length > 500) return undefined;
  const kind = m.kind === "video" ? "video" : m.kind === "image" ? "image" : undefined;
  if (!kind) return undefined;
  return { src, kind, cid: typeof m.cid === "string" ? m.cid.slice(0, 100) : undefined };
}

const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : undefined);
const num = (v: unknown, { min, max }: { min: number; max: number }) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined;
const oneOf = <T extends string>(v: unknown, options: readonly T[]) => (options.includes(v as T) ? (v as T) : undefined);

/** Drops undefined fields, and the object itself when nothing is left. */
function compact<T extends object>(o: T): T | undefined {
  const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  return Object.keys(out).length ? out : undefined;
}

function claim(v: unknown): ClaimStyle | undefined {
  if (!v || typeof v !== "object") return undefined;
  const c = v as Record<string, any>;
  const L = CLAIM_LIMITS;
  return compact<ClaimStyle>({
    backgroundColor: hex(c.backgroundColor),
    dim: num(c.dim, L.dim),
    opacity: num(c.opacity, L.opacity),
    saturation: num(c.saturation, L.saturation),
    artwork: compact({
      size: num(c.artwork?.size, L.size),
      position: oneOf(c.artwork?.position, ["top", "center", "bottom"] as const),
      x: num(c.artwork?.x, L.x),
      y: num(c.artwork?.y, L.y),
      radius: num(c.artwork?.radius, L.radius),
      borderWidth: num(c.artwork?.borderWidth, L.borderWidth),
      borderColor: hex(c.artwork?.borderColor),
      shadow: typeof c.artwork?.shadow === "boolean" ? (c.artwork.shadow ? 50 : 0) : num(c.artwork?.shadow, L.shadow),
    }),
    text: compact({ size: num(c.text?.size, L.textSize), color: hex(c.text?.color), align: oneOf(c.text?.align, ["left", "center"] as const) }),
    dial: c.dial && typeof c.dial === "object" ? compact(sanitizeRing(c.dial)) : undefined,
    // Colors only: the wording is fixed, and any saved before is dropped on the next save.
    alerts: compact({
      color: hex(c.alerts?.color),
      background: hex(c.alerts?.background),
    }),
  });
}

/** A drop's vault look from a request: known fields within limits; nothing valid → undefined. */
export function sanitizeVaultLook(input: unknown): VaultLook | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const v = input as Record<string, unknown>;
  return compact<VaultLook>({
    background: sanitizeMedia(v.background),
    backgroundColor: hex(v.backgroundColor),
    textColor: hex(v.textColor),
    opacity: num(v.opacity, CLAIM_LIMITS.opacity),
    saturation: num(v.saturation, CLAIM_LIMITS.saturation),
    dim: num(v.dim, CLAIM_LIMITS.dim),
  });
}

/** Keeps only known slots and values within CLAIM_LIMITS; anything else is dropped. */
export function sanitizeTheme(input: unknown): KeystoneTheme {
  const t = (input && typeof input === "object" ? input : {}) as Record<string, any>;
  const slot = <K extends string>(key: K, m: ThemeMedia | undefined) => (m ? ({ [key]: m } as Record<K, ThemeMedia>) : undefined);
  const out: KeystoneTheme = {
    background: slot("media", sanitizeMedia(t.background?.media)),
    gallery: slot("banner", sanitizeMedia(t.gallery?.banner)),
    claim: claim(t.claim),
    drops: dropsTheme(t.drops),
  };
  for (const k of Object.keys(out) as (keyof KeystoneTheme)[]) if (!out[k]) delete out[k];
  return out;
}

/** The Drops window's background and style, or undefined when both are standard. */
function dropsTheme(v: unknown): KeystoneTheme["drops"] {
  if (!v || typeof v !== "object") return undefined;
  const d = v as Record<string, unknown>;
  const background = sanitizeMedia(d.background);
  const style = sanitizeDropsStyle(d.style);
  return background || style ? { ...(background ? { background } : {}), ...(style ? { style } : {}) } : undefined;
}

/** ipfs://<cid> → gateway URL; everything else unchanged. */
export function mediaUrl(src: string): string {
  if (!src.startsWith("ipfs://")) return src;
  const gw = process.env.NEXT_PUBLIC_PINATA_GATEWAY || "gateway.pinata.cloud";
  return `https://${gw}/ipfs/${src.slice(7)}`;
}
