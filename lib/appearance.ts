/**
 * Member page styling: Main Menu (Operators) and My Keystones (set per
 * operator) and the Drops window (per keystone). Every screen, the claim
 * screen included (lib/theme), offers the same controls: the element's size,
 * shadow, corners and border; its position (and, with several, direction,
 * padding and spacing); the background's color, opacity, saturation and
 * darkening; and the text color. Client-safe: the member pages, the
 * console editor and the API all read the same limits and defaults.
 *
 * Every field is optional; a missing field means the standard look, so
 * operators saved before these settings existed render exactly as before.
 */

import type { CSSProperties } from "react";

export interface MenuStyle {
  /** Round icon diameter on a phone, in px. */
  iconSize?: number;
  /** Icon shadow strength, 0 (none) to 100. */
  iconShadow?: number;
  /** Background saturation, % (0 grey, 100 as uploaded, 200 vivid). */
  saturation?: number;
  /** Background opacity, % (0 hides it, 100 as uploaded). */
  opacity?: number;
  /** How much the background is darkened, % (0 none, the standard; 100 black). */
  dim?: number;
  /** Icon border thickness in px; 0 is none. */
  iconBorderWidth?: number;
  /** Icon border color, #RRGGBB. */
  iconBorderColor?: string;
  /** Icon corner radius, % of its size: 50 is a circle, 0 a square. */
  iconRadius?: number;
  /** Icon shift from its standard spot, % of the screen width (negative is left). */
  iconX?: number;
  /** Icon shift from its standard spot, % of the screen height (negative is up). */
  iconY?: number;
  /** Page color behind (or instead of) the background media, #RRGGBB. */
  backgroundColor?: string;
  /** Text and icon color, #RRGGBB; unset follows the background (light on dark). */
  textColor?: string;
}

/** How My Keystones lays out the artwork: a vertical column or a sideways-scrolling row. */
export type KeystonesDirection = "column" | "row";

/**
 * The dial around each keystone on My Keystones: none; a plain line; a line on
 * a faint dark band (reads on light and dark artwork); a line with a soft glow
 * of its own color; or a line with a soft dark shadow.
 */
export type RingStyle = "none" | "line" | "keyline" | "glow" | "shadow";
export const RING_STYLES: { value: RingStyle; label: string }[] = [
  { value: "none", label: "None" },
  { value: "line", label: "Line" },
  { value: "keyline", label: "Keyline" },
  { value: "glow", label: "Glow" },
  { value: "shadow", label: "Shadow" },
];

/** A dial's settings, all filled in (My Keystones tiles, drop cards, the claim screen). */
export type RingFields = { ringStyle: RingStyle; ringColor: string; ringOpacity: number; ringWidth: number; ringGap: number };
/** The standard dial: a 1 px white line on the edge with a light halo ("Hug + light halo"). */
export const RING_STANDARD: RingFields = { ringStyle: "glow", ringColor: "#FFFFFF", ringOpacity: 45, ringWidth: 1, ringGap: 0 };

/** Saved dial fields over a standard. */
export function ringFields(s: Partial<RingFields> | undefined, standard: RingFields = RING_STANDARD): RingFields {
  return {
    ringStyle: s?.ringStyle ?? standard.ringStyle,
    ringColor: s?.ringColor ?? standard.ringColor,
    ringOpacity: s?.ringOpacity ?? standard.ringOpacity,
    ringWidth: s?.ringWidth ?? standard.ringWidth,
    ringGap: s?.ringGap ?? standard.ringGap,
  };
}

export interface KeystonesStyle {
  /** Keystone artwork width on a phone, in px; each keeps its own proportions. */
  keystoneSize?: number;
  /** Keystone shadow strength, 0 (none) to 100. */
  keystoneShadow?: number;
  /** Background saturation, % (0 grey, 100 as uploaded, 200 vivid). */
  saturation?: number;
  /** Background opacity, % (0 hides it, 100 as uploaded). */
  opacity?: number;
  /** How much the background is darkened, % (0 none, the standard; 100 black). */
  dim?: number;
  /** Keystone border thickness in px; 0 is none. */
  keystoneBorderWidth?: number;
  /** Keystone border color, #RRGGBB. */
  keystoneBorderColor?: string;
  /** Keystone corner radius in px. */
  keystoneRadius?: number;
  /** Keystones shift from their standard spot, % of the screen width (negative is left). */
  keystonesX?: number;
  /** Keystones shift from their standard spot, % of the screen height (negative is up). */
  keystonesY?: number;
  /** Column (standard) or row. */
  keystonesDirection?: KeystonesDirection;
  /** Space between keystones, px; unset uses the direction's standard. */
  keystonesGap?: number;
  /** The dial around each keystone (RingStyle). */
  ringStyle?: RingStyle;
  /** Dial color, #RRGGBB. */
  ringColor?: string;
  /** Dial opacity, %. */
  ringOpacity?: number;
  /** Dial line thickness, px. */
  ringWidth?: number;
  /** Space between the keystone's edge and the dial, px; 0 hugs the edge. */
  ringGap?: number;
  /** Space between the keystones and the screen's sides, px; unset uses the direction's standard. */
  keystonesPadding?: number;
  /** Page color behind (or instead of) the background media, #RRGGBB. */
  backgroundColor?: string;
  /** Text and icon color, #RRGGBB; unset follows the background (light on dark). */
  textColor?: string;
}

/** Drop card shape in the member Drops window, width:height. */
export type DropShape = "3:1" | "2:1" | "1:1";

/** The member Drops window (one keystone's drops as cards), set in the keystone's Customize tab. */
export interface DropsStyle {
  /** Card width, % of the screen. */
  cardSize?: number;
  /** Card shape (width:height); 3:1 like the vault banner. */
  cardShape?: DropShape;
  /** Space between cards, px. */
  cardGap?: number;
  /** Space around the cards (from the screen's edges), px. */
  cardPadding?: number;
  /** Card shadow strength, 0 (none) to 100. */
  cardShadow?: number;
  /** Card corner radius in px. */
  cardRadius?: number;
  /** Card border thickness in px; 0 is none. */
  cardBorderWidth?: number;
  /** Card border color, #RRGGBB. */
  cardBorderColor?: string;
  /** The dial around each card (RingStyle); the rest as on My Keystones. */
  ringStyle?: RingStyle;
  ringColor?: string;
  ringOpacity?: number;
  ringWidth?: number;
  ringGap?: number;
  /** Cards in a column (standard) or a sideways-scrolling row. */
  cardsDirection?: KeystonesDirection;
  /** Cards shift from their standard spot, % of the screen width (negative is left). */
  cardsX?: number;
  /** Cards shift from their standard spot, % of the screen height (negative is up). */
  cardsY?: number;
  /** Background saturation, % (0 grey, 100 as uploaded, 200 vivid). */
  saturation?: number;
  /** Background opacity, % (0 hides it, 100 as uploaded). */
  opacity?: number;
  /** How much the background is darkened, % (0 none, the standard; 100 black). */
  dim?: number;
  /** Page color behind (or instead of) the background media, #RRGGBB; unset uses the claim screen's. */
  backgroundColor?: string;
  /** Text and icon color, #RRGGBB; unset follows the background (light on dark). */
  textColor?: string;
}

export const STYLE_LIMITS = {
  iconSize: { min: 120, max: 320, standard: 232 },
  keystoneSize: { min: 120, max: 340, standard: 208 },
  shadow: { min: 0, max: 100, standard: 50 },
  saturation: { min: 0, max: 200, standard: 100 },
  opacity: { min: 0, max: 100, standard: 100 },
  dim: { min: 0, max: 100, standard: 0 },
  borderWidth: { min: 0, max: 12, standard: 0 },
  borderColor: { standard: "#FFFFFF" },
  iconRadius: { min: 0, max: 50, standard: 50 },
  keystoneRadius: { min: 0, max: 48, standard: 10 },
  ringStyle: { standard: "glow" },
  ringColor: { standard: "#FFFFFF" },
  ringOpacity: { min: 0, max: 100, standard: 45 },
  ringWidth: { min: 1, max: 4, standard: 1 },
  ringGap: { min: 0, max: 12, standard: 0 },
  iconX: { min: -40, max: 40, standard: 0 },
  iconY: { min: -35, max: 35, standard: 0 },
  keystonesX: { min: -40, max: 40, standard: 0 },
  keystonesY: { min: -20, max: 60, standard: 0 },
  keystonesDirection: { standard: "column" },
  /** Column and row lay keystones out a little differently, so each has its own standard. */
  keystonesGap: { min: 0, max: 64, column: 32, row: 24 },
  keystonesPadding: { min: 0, max: 48, column: 16, row: 24 },
  cardSize: { min: 40, max: 100, standard: 100 },
  cardShape: { standard: "3:1" },
  cardGap: { min: 0, max: 40, standard: 12 },
  cardPadding: { min: 0, max: 48, standard: 16 },
  cardShadow: { min: 0, max: 100, standard: 0 },
  cardRadius: { min: 0, max: 48, standard: 0 },
  cardsX: { min: -40, max: 40, standard: 0 },
  cardsY: { min: -20, max: 60, standard: 0 },
} as const;

/** Every value filled in, for rendering. */
export function menuStyle(s?: MenuStyle): Required<MenuStyle> {
  const L = STYLE_LIMITS;
  return {
    iconSize: s?.iconSize ?? L.iconSize.standard,
    iconShadow: s?.iconShadow ?? L.shadow.standard,
    saturation: s?.saturation ?? L.saturation.standard,
    opacity: s?.opacity ?? L.opacity.standard,
    dim: s?.dim ?? L.dim.standard,
    iconBorderWidth: s?.iconBorderWidth ?? L.borderWidth.standard,
    iconBorderColor: s?.iconBorderColor ?? L.borderColor.standard,
    iconRadius: s?.iconRadius ?? L.iconRadius.standard,
    iconX: s?.iconX ?? L.iconX.standard,
    iconY: s?.iconY ?? L.iconY.standard,
    backgroundColor: s?.backgroundColor ?? "",
    textColor: s?.textColor ?? "",
  };
}

export function keystonesStyle(s?: KeystonesStyle): Required<KeystonesStyle> {
  const L = STYLE_LIMITS;
  const dir = s?.keystonesDirection ?? L.keystonesDirection.standard;
  return {
    keystoneSize: s?.keystoneSize ?? L.keystoneSize.standard,
    keystoneShadow: s?.keystoneShadow ?? L.shadow.standard,
    saturation: s?.saturation ?? L.saturation.standard,
    opacity: s?.opacity ?? L.opacity.standard,
    dim: s?.dim ?? L.dim.standard,
    keystoneBorderWidth: s?.keystoneBorderWidth ?? L.borderWidth.standard,
    keystoneBorderColor: s?.keystoneBorderColor ?? L.borderColor.standard,
    keystoneRadius: s?.keystoneRadius ?? L.keystoneRadius.standard,
    keystonesX: s?.keystonesX ?? L.keystonesX.standard,
    keystonesY: s?.keystonesY ?? L.keystonesY.standard,
    keystonesDirection: dir,
    keystonesGap: s?.keystonesGap ?? L.keystonesGap[dir],
    keystonesPadding: s?.keystonesPadding ?? L.keystonesPadding[dir],
    ...ringFields(s),
    backgroundColor: s?.backgroundColor ?? "",
    textColor: s?.textColor ?? "",
  };
}

export function dropsStyle(s?: DropsStyle): Required<DropsStyle> {
  const L = STYLE_LIMITS;
  return {
    cardSize: s?.cardSize ?? L.cardSize.standard,
    cardShape: s?.cardShape ?? L.cardShape.standard,
    cardGap: s?.cardGap ?? L.cardGap.standard,
    cardPadding: s?.cardPadding ?? L.cardPadding.standard,
    cardShadow: s?.cardShadow ?? L.cardShadow.standard,
    cardRadius: s?.cardRadius ?? L.cardRadius.standard,
    cardBorderWidth: s?.cardBorderWidth ?? L.borderWidth.standard,
    cardBorderColor: s?.cardBorderColor ?? L.borderColor.standard,
    ...ringFields(s),
    cardsDirection: s?.cardsDirection ?? L.keystonesDirection.standard,
    cardsX: s?.cardsX ?? L.cardsX.standard,
    cardsY: s?.cardsY ?? L.cardsY.standard,
    saturation: s?.saturation ?? L.saturation.standard,
    opacity: s?.opacity ?? L.opacity.standard,
    dim: s?.dim ?? L.dim.standard,
    backgroundColor: s?.backgroundColor ?? "",
    textColor: s?.textColor ?? "",
  };
}

/** CSS aspect-ratio for a drop card shape. */
export const dropAspect = (shape: DropShape) => shape.replace(":", " / ");

/**
 * A box-shadow from layers drawn at the standard strength (50). Lower fades and
 * tightens them, higher darkens and spreads them; 0 is no shadow.
 */
function scaledShadow(layers: [y: number, blur: number, spread: number, alpha: number][], strength: number, scale = 1): string {
  if (strength <= 0) return "none";
  const k = strength / STYLE_LIMITS.shadow.standard;
  const reach = (0.5 + 0.5 * k) * scale;
  const px = (n: number) => `${Math.round(n * reach * 10) / 10}px`;
  return layers.map(([y, blur, spread, a]) => `0 ${px(y)} ${px(blur)} ${px(spread)} rgba(0,0,0,${Math.min(1, Math.round(a * k * 100) / 100)})`).join(", ");
}

/** Main Menu icon shadow; `scale` shrinks it for the console's smaller preview. */
export const iconShadow = (strength: number, scale = 1) =>
  scaledShadow([[4, 12, 0, 0.35], [28, 70, -10, 0.75]], strength, scale);

/** My Keystones artwork shadow. */
export const keystoneShadow = (strength: number, scale = 1) =>
  scaledShadow([[2, 6, 0, 0.22], [20, 44, -10, 0.6]], strength, scale);

/** CSS border, or undefined at 0; `scale` shrinks it for the console preview. */
export const borderCss = (width: number, color: string, scale = 1) =>
  width > 0 ? `${Math.max(1, Math.round(width * scale * 10) / 10)}px solid ${color}` : undefined;

/** CSS filter for a background at this saturation, or undefined when unchanged. */
/**
 * CSS `translate` for a position shift. `x`/`y` are % of the screen; on the
 * member pages a percent of the screen is 1vw / 1dvh, and inside a contained
 * preview it's that preview's size (pass the units). Undefined when unmoved.
 * `translate` stacks with `transform`, so the tap-bump animation still plays.
 */
export const rgba = (hex: string, alpha: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.round(alpha * 1000) / 1000})`;
};

/**
 * The dial around a My Keystones tile: styles for an absolutely positioned
 * element over the tile (it sits `ringGap` outside the tile's edge and follows
 * its corners). Null when there is no dial. `scale` shrinks it for previews.
 */
export function ringCss(s: Pick<Required<KeystonesStyle>, "ringStyle" | "ringColor" | "ringOpacity" | "ringWidth" | "ringGap" | "keystoneRadius">, scale = 1): CSSProperties | null {
  if (s.ringStyle === "none" || s.ringOpacity <= 0) return null;
  const w = s.ringWidth * scale;
  const out = (s.ringGap + s.ringWidth) * scale;
  const a = s.ringOpacity / 100;
  const color = rgba(s.ringColor, a);
  const shadow =
    s.ringStyle === "keyline" ? `0 0 0 ${w}px ${rgba("#000000", a * 0.7)}, inset 0 0 0 ${w}px ${rgba("#000000", a * 0.7)}`
    : s.ringStyle === "glow" ? `0 0 ${4 * w + 2 * scale}px ${rgba(s.ringColor, Math.min(1, a * 1.2))}`
    : s.ringStyle === "shadow" ? `0 ${scale}px ${3 * scale}px ${rgba("#000000", 0.25 + a * 0.4)}`
    : undefined;
  return { inset: -out, borderRadius: (s.keystoneRadius + s.ringGap + s.ringWidth) * scale, border: `${w}px solid ${color}`, boxShadow: shadow };
}

/**
 * The dial drawn on an element itself (an outline, so it moves with the element
 * and isn't clipped by its overflow): for drop cards. `shadow` is the card's
 * own shadow, kept under the dial's glow or shadow.
 */
export function ringOutline(f: RingFields, shadow?: string): CSSProperties {
  const base = shadow && shadow !== "none" ? shadow : undefined;
  if (f.ringStyle === "none" || f.ringOpacity <= 0) return { boxShadow: base };
  const a = f.ringOpacity / 100;
  const w = f.ringWidth;
  const extra =
    f.ringStyle === "keyline" ? `0 0 0 ${f.ringGap + 2 * w}px ${rgba("#000000", a * 0.7)}`
    : f.ringStyle === "glow" ? `0 0 ${4 * w + 2}px ${rgba(f.ringColor, Math.min(1, a * 1.2))}`
    : f.ringStyle === "shadow" ? `0 1px 3px ${rgba("#000000", 0.25 + a * 0.4)}`
    : undefined;
  return {
    outline: `${w}px solid ${rgba(f.ringColor, a)}`,
    outlineOffset: f.ringGap,
    boxShadow: [extra, base].filter(Boolean).join(", ") || undefined,
  };
}

export const shiftCss = (x: number, y: number, ux = "1vw", uy = "1dvh") =>
  x || y ? `calc(${x} * ${ux}) calc(${y} * ${uy})` : undefined;

export const saturationFilter = (saturation: number) => (saturation === STYLE_LIMITS.saturation.standard ? undefined : `saturate(${saturation / 100})`);

// ── Validation (API) ──────────────────────────────────────────────

const int = (v: unknown, { min, max }: { min: number; max: number }) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined;

const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : undefined);

function compact<T extends object>(o: T): T | undefined {
  const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  return Object.keys(out).length ? out : undefined;
}

/** A submitted dial's fields, clamped; unknown or invalid ones are left out. */
export function sanitizeRing(s: Record<string, unknown>): Partial<RingFields> {
  const L = STYLE_LIMITS;
  return {
    ringStyle: RING_STYLES.some((r) => r.value === s.ringStyle) ? (s.ringStyle as RingStyle) : undefined,
    ringColor: hex(s.ringColor),
    ringOpacity: int(s.ringOpacity, L.ringOpacity),
    ringWidth: int(s.ringWidth, L.ringWidth),
    ringGap: int(s.ringGap, L.ringGap),
  };
}

/** Clamps a submitted Main Menu style; unknown fields are dropped. */
export function sanitizeMenuStyle(v: unknown): MenuStyle | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const s = v as Record<string, unknown>;
  const L = STYLE_LIMITS;
  return compact<MenuStyle>({
    iconSize: int(s.iconSize, L.iconSize),
    iconShadow: int(s.iconShadow, L.shadow),
    saturation: int(s.saturation, L.saturation),
    opacity: int(s.opacity, L.opacity),
    dim: int(s.dim, L.dim),
    iconBorderWidth: int(s.iconBorderWidth, L.borderWidth),
    iconBorderColor: hex(s.iconBorderColor),
    iconRadius: int(s.iconRadius, L.iconRadius),
    iconX: int(s.iconX, L.iconX),
    iconY: int(s.iconY, L.iconY),
    backgroundColor: hex(s.backgroundColor),
    textColor: hex(s.textColor),
  });
}

/** Clamps a submitted My Keystones style; unknown fields are dropped. */
export function sanitizeKeystonesStyle(v: unknown): KeystonesStyle | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const s = v as Record<string, unknown>;
  const L = STYLE_LIMITS;
  return compact<KeystonesStyle>({
    keystoneSize: int(s.keystoneSize, L.keystoneSize),
    keystoneShadow: int(s.keystoneShadow, L.shadow),
    saturation: int(s.saturation, L.saturation),
    opacity: int(s.opacity, L.opacity),
    dim: int(s.dim, L.dim),
    keystoneBorderWidth: int(s.keystoneBorderWidth, L.borderWidth),
    keystoneBorderColor: hex(s.keystoneBorderColor),
    keystoneRadius: int(s.keystoneRadius, L.keystoneRadius),
    keystonesX: int(s.keystonesX, L.keystonesX),
    keystonesY: int(s.keystonesY, L.keystonesY),
    keystonesDirection: s.keystonesDirection === "row" || s.keystonesDirection === "column" ? s.keystonesDirection : undefined,
    keystonesGap: int(s.keystonesGap, L.keystonesGap),
    keystonesPadding: int(s.keystonesPadding, L.keystonesPadding),
    ...sanitizeRing(s),
    backgroundColor: hex(s.backgroundColor),
    textColor: hex(s.textColor),
  });
}

/** Clamps a submitted Drops window style; unknown fields are dropped. */
export function sanitizeDropsStyle(v: unknown): DropsStyle | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const s = v as Record<string, unknown>;
  const L = STYLE_LIMITS;
  return compact<DropsStyle>({
    cardSize: int(s.cardSize, L.cardSize),
    cardShape: s.cardShape === "3:1" || s.cardShape === "2:1" || s.cardShape === "1:1" ? s.cardShape : undefined,
    cardGap: int(s.cardGap, L.cardGap),
    cardPadding: int(s.cardPadding, L.cardPadding),
    cardShadow: int(s.cardShadow, L.cardShadow),
    cardRadius: int(s.cardRadius, L.cardRadius),
    cardBorderWidth: int(s.cardBorderWidth, L.borderWidth),
    cardBorderColor: hex(s.cardBorderColor),
    ...sanitizeRing(s),
    cardsDirection: s.cardsDirection === "row" || s.cardsDirection === "column" ? s.cardsDirection : undefined,
    cardsX: int(s.cardsX, L.cardsX),
    cardsY: int(s.cardsY, L.cardsY),
    saturation: int(s.saturation, L.saturation),
    opacity: int(s.opacity, L.opacity),
    dim: int(s.dim, L.dim),
    backgroundColor: hex(s.backgroundColor),
    textColor: hex(s.textColor),
  });
}
