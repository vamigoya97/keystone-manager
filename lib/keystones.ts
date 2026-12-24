/**
 * Types and defaults for keystones: the one token operators issue.
 *
 * A keystone is an NFC-linked pass (KeystonePass ERC-721) that unlocks a
 * private gallery. It can optionally carry dates and a location, for a
 * gathering or a season; without dates it's ongoing. Each keystone has one
 * link: /x/<slug> (claim), /x/<slug>/tap (chip landing, ?c=<chipId>&s=<sig>)
 * and /x/<slug>/gallery. Operators manage them at /manager.
 *
 * Safe to import on client and server — no secrets live here.
 */

import type { NetworkId } from "./networks";
import type { DropsStyle, KeystoneLook, KeystonesStyle, MenuStyle, RingFields } from "./appearance";

// ── Operators ───────────────────────────────────────────────────

/**
 * An operator is a creator, community or brand (e.g. "GOAT community") that
 * issues keystones. Every keystone belongs to one operator; the console is
 * organized by operator.
 * (Per-operator logins come later; for now one admin allowlist runs everything.)
 */
export interface Operator {
  id: string;
  name: string;
  createdAt: string;
  appearance?: OperatorAppearance;
  /**
   * Which networks this operator may deploy to, and the wallet it signs with on
   * each. Missing → the legacy network with PRIVATE_KEY (see lib/networks).
   * Operator-console only: never send it to member pages.
   */
  networks?: Partial<Record<NetworkId, OperatorNetwork>>;
}

/** One network's settings for an operator. */
export interface OperatorNetwork {
  /** May deploy new keystone contracts here. Existing contracts keep minting either way. */
  enabled: boolean;
  /** Name of the environment variable holding the signing key (PRIVATE_KEY or WALLET_*). Never the key. */
  wallet?: string;
}

/** Public artwork for the operator picker and their member keystone list. */
export interface OperatorAppearance {
  icon?: ThemeMedia;
  /** Behind this operator's My Keystones page (and Operators, unless menuBackground is set). */
  background?: ThemeMedia;
  /** Behind this operator on the Operators page (Main Menu). Missing → background. */
  menuBackground?: ThemeMedia;
  /** Main Menu icon size and shadow, background saturation (lib/appearance). */
  menuStyle?: MenuStyle;
  /** My Keystones artwork size and shadow, background saturation (lib/appearance). */
  keystonesStyle?: KeystonesStyle;
}

export const OPERATOR_ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** What a gallery item is. Missing on older items → "image". */
export type GalleryKind = "image" | "video" | "audio" | "qr";

/** One item in a keystone's gallery (the vault): a photo, short clip, audio note or QR code. */
export interface GalleryItem {
  kind?: GalleryKind;
  /**
   * Display URL. For private files this is a stable key (`private:<cid>`);
   * the server swaps in a short-lived signed URL only for holders.
   * QR codes use `qr:<id>` (they have no file).
   */
  src: string;
  /** IPFS CID when the file was uploaded through the admin page. */
  cid?: string;
  /** Stored on Pinata's private network (not reachable via public gateways). */
  private?: boolean;
  /** Pinata file id — needed to delete private files. */
  pinataId?: string;
  /** API responses only: the stored `src`, since `src` there is a rotating signed URL. */
  key?: string;
  /**
   * The file name for uploads (console only: members never see it), the label
   * for QR codes.
   */
  alt: string;
  /** Photos, clips and audio notes: a short title members see. Unset → no name shown. */
  title?: string;
  /** Pixel size for photos and clips; audio and QR codes use 1×1. */
  width: number;
  height: number;
  /** Clips and audio notes: length in seconds. */
  duration?: number;
  /** QR codes: the link it encodes (only ever sent to holders, like the files). */
  url?: string;
  /** QR codes: text on the card's front; tapping the card flips it to the code. */
  text?: string;
  /**
   * QR codes: what the card's front shows instead of the label and plain
   * `text`. Missing → the label and `text`, as cards had before fronts.
   */
  front?: QrFront;
  /** QR codes: the text front's look (text size, background). Missing → standard. */
  qrCard?: QrCardStyle;
  /** Audio notes: the card's colors (background, play button and waveform, text). Missing → the vault's own. */
  audioCard?: AudioCardStyle;
  /** Spans both columns of the vault (landscape photos and clips, audio notes). */
  wide?: boolean;
  /**
   * Set when an operator has arranged the vault: true = same row as the item
   * before it, false = starts a new row. Unset (never arranged, or added
   * since) = paired automatically.
   */
  sameRow?: boolean;
  /** Set when the item arrived in a media drop (Keystone.drops): hidden until the drop is out, and from members it isn't for. */
  dropId?: string;
}

/**
 * A media drop: a batch of items an operator adds to the vault (every
 * addition after the original set is one), optionally titled.
 * Its items live in the gallery (with `dropId`); members see them once
 * `sendAt` has passed, and only when they're in `members` (if set). The vault
 * marks drops a member hasn't seen yet as new.
 */
export interface Drop {
  id: string;
  /** Shown above the drop while it's new. Missing → the vault says "New in the vault". */
  title?: string;
  /** Optional line shown under the title in the vault. */
  note?: string;
  /** Its card's media in the member Drops window and the banner above its vault (public IPFS). Missing → its first photo or clip. */
  banner?: ThemeMedia;
  createdAt: string;
  /** When members can see it (ISO). Equal to createdAt when sent right away. */
  sendAt: string;
  /** Lowercase wallet addresses of the members it's for. Missing → every holder. */
  members?: string[];
  /** "draft": being put together in the console; members see nothing until it's committed. Missing → committed. */
  status?: "draft";
  /**
   * The vault's original set (id ORIGINAL_DROP): the items it had before drops
   * existed. Created the first time an operator edits it; never marked New.
   */
  original?: boolean;
  /** Its vault's look (background, description color); missing → the claim screen's background. */
  look?: VaultLook;
}

/**
 * A drop's vault look. A background image or clip (with opacity, saturation and
 * darken) replaces the claim screen's; a color alone gives a solid page; the
 * description color tints the text at the end of the vault.
 */
export type VaultLook = {
  background?: ThemeMedia;
  backgroundColor?: string;
  textColor?: string;
  opacity?: number;
  saturation?: number;
  dim?: number;
};

/** Id of the original-set drop. Vault items with no dropId belong to it. */
export const ORIGINAL_DROP = "original";

/** What a member is told about a drop: never who else it went to. */
export type MemberDrop = Pick<Drop, "id" | "title" | "note" | "sendAt" | "banner" | "original" | "look">;

/**
 * A QR card's front.
 *  rich   the label over formatted text: **bold**, *italic*, [links](https://…) and
 *         line breaks (lib/richText parses it; nothing else renders)
 *  media  a square image or GIF, or a short muted looping clip (public IPFS, like theme media)
 */
/** A QR card front's look: text size as % of standard (80–200), background #RRGGBB (text turns light on dark). */
export type QrCardStyle = { textSize?: number; background?: string };

/**
 * An audio note's colors, each #RRGGBB: the card's background, the accent (play button and the played
 * part of the waveform; the rest is a faint shade of it) and the text (title and time). Unset text
 * turns light or dark to suit a set background; an unset accent follows the text.
 */
export type AudioCardStyle = { background?: string; accent?: string; text?: string };

export type QrFront = { kind: "rich"; rich: string } | { kind: "media"; media: ThemeMedia };

export const galleryKind = (g: Pick<GalleryItem, "kind">): GalleryKind => g.kind ?? "image";

export interface TokenConfig {
  /** Contract address. Undefined → demo mode (dev only, no chain calls). */
  address?: `0x${string}`;
  standard: "erc20" | "erc721";
  symbol: string;
  /** Raw units required to count as a holder (and minted per claim). Decimal string. */
  minBalance: string;
  /** Deployment tx when the contract was deployed from the operator console. */
  deployTx?: string;
  /** Network the contract is on. Missing → the legacy network (lib/networks). */
  network?: NetworkId;
  /** Wallet that owns the contract (set at deploy). Writes check the signer still matches. */
  owner?: `0x${string}`;
}

export interface Keystone {
  /**
   * URL name: /x/<slug>. Set when the keystone is created and independent of its name. It can
   * be changed until it's locked (see linkLock): after that chips and the contract depend on it.
   */
  slug: string;
  /** Slugs this token had before a rename. Old links redirect to the current slug. */
  previousSlugs?: string[];
  /** When it was created in the console (ISO). Older keystones don't have it; the store keeps them in creation order. */
  createdAt?: string;
  /**
   * Slug the token's chips are bound to: static link signatures, NTAG 424 key derivation and
   * replay counters. Set to the original slug on the first rename so programmed chips keep working.
   */
  chipScope?: string;
  name: string;
  description: string;
  /** Operator that issued this keystone. */
  operatorId: string;
  /** Optional first day, YYYY-MM-DD. Undated keystones are ongoing. */
  startDate?: string;
  /** Optional last day for multi-day keystones, YYYY-MM-DD. */
  endDate?: string;
  /** Optional place, e.g. "Hills of Sonoma County". */
  location?: string;
  /** Operator-defined traits, committed as contract attributes after the built-in Location and dates. */
  traits?: KeystoneTrait[];
  /** Token artwork. Leave undefined to render the generated placeholder card. */
  tokenImage?: string;
  /** IPFS CID of tokenImage — committed on chain as ipfs://<cid> when a pass is deployed. */
  tokenImageCid?: string;
  /**
   * Optional short looping video artwork (public IPFS, MP4/WebM up to 15 s). When set,
   * tokenImage is its still frame: wallets show the still and play the video.
   */
  tokenVideo?: string;
  /** IPFS CID of tokenVideo — committed on chain as animation_url (ipfs://<cid>). */
  tokenVideoCid?: string;
  /** Two colors used by the placeholder token card + page glow. */
  palette: [string, string];
  token: TokenConfig;
  gallery: GalleryItem[];
  /**
   * Which chips can open a claim session. Missing → "static".
   *  static   NTAG 213/215 with signed static links (?c=&s=); copyable
   *  ntag424  NTAG 424 DNA SUN links (?picc_data=&cmac=); every tap is single-use
   */
  chipSecurity?: ChipSecurity;
  /** Operator customization of the tap, claim and gallery steps. */
  theme?: KeystoneTheme;
  /** Media drops pushed into the vault, oldest first. Operator-only; members get MemberDrop. */
  drops?: Drop[];
  /**
   * When an operator archived it (ISO). Archived keystones stay in the console, can be
   * restored or deleted, and are hidden from members: their pages 404 and taps can't claim.
   */
  archivedAt?: string;
  /** When chip links bound to its URL were first generated (Chips tab). Locks the link. */
  chipsIssuedAt?: string;
  /**
   * Every batch of static chip links made in the console, oldest first. Links are signed
   * from the chip ID, so the console rebuilds each URL from these; nothing secret is stored.
   * Operator-only: never sent to member pages.
   */
  chipRuns?: ChipRun[];
  /**
   * Chip ID → when the operator marked its link as set to a physical keystone (ISO). The app
   * can't see a link being written, so this is their own record. Operator-only, like chipRuns.
   */
  chipsSet?: Record<string, string>;
  /**
   * Chip ID → when the operator deleted its link (ISO). The link is refused from then on, unless a
   * later batch makes the same ID again. Operator-only, like chipRuns.
   */
  chipsDeleted?: Record<string, string>;
  /** Burns and the contract handover done while deleting it, so a retry picks up where it left off. */
  retired?: { burned: number; renounceTx?: string };
}

export type ChipSecurity = "static" | "ntag424";

/** One key–value trait. Numbers are committed as numbers (`display_type: "number"`). */
export interface KeystoneTrait {
  key: string;
  value: string;
  type?: "text" | "number";
}

// ── Customization (operator "Customize" tab) ────────────────────

/** An uploaded image, GIF or short looping video (public IPFS). */
export interface ThemeMedia {
  src: string;
  cid?: string;
  kind: "image" | "video";
}


/**
 * Operator customization: background and banner media (images, GIFs or short
 * looping videos on public IPFS) plus the claim screen's styling. Copy and
 * animations not listed here use the standard look (lib/theme.ts).
 */
export interface KeystoneTheme {
  /** Behind every step. */
  background?: { media?: ThemeMedia };
  /** Gallery: wide banner above the photos (set in the Drops tab). */
  gallery?: { banner?: ThemeMedia };
  /** How the keystone looks on every page it appears (corners, shadow, dial); lib/appearance keystoneLook has the standard. */
  look?: KeystoneLook;
  /** Claim screen: its background and layout. Every field is optional; lib/theme.ts has the defaults and limits. */
  claim?: ClaimStyle;
  /** The member Drops window: its own background (else the keystone's) and card styling (lib/appearance). */
  drops?: { background?: ThemeMedia; style?: DropsStyle };
}

export type ArtworkPosition = "top" | "center" | "bottom";

export interface ClaimStyle {
  /** Shown behind (or instead of) the background media, as #RRGGBB. */
  backgroundColor?: string;
  /** How much the background media is darkened, 0–100 (%); none by default. */
  dim?: number;
  /** Background media opacity over the color, 0–100 (%); 100 as uploaded. */
  opacity?: number;
  /** Background media saturation, 0–200 (%); 100 as uploaded. */
  saturation?: number;
  artwork?: {
    /** Width as a share of the claim screen's column, 25–100 (%); 50 when unset. */
    size?: number;
    position?: ArtworkPosition;
    /** Shift from its standard spot, % of the screen width (negative is left). */
    x?: number;
    /** Shift from its standard spot, % of the screen height (negative is up). */
    y?: number;
    /** @deprecated Older saves: now `theme.look.radius` (moved there on the next save). */
    radius?: number;
    /** @deprecated Older saves: now `theme.look.shadow`. */
    shadow?: number | boolean;
  };
  /** @deprecated Older saves: now `theme.look`'s dial fields. */
  dial?: Partial<RingFields>;
  /** The description under the artwork. */
  text?: { size?: number; color?: string; align?: "left" | "center" };
  /**
   * Alert colors. The claim wording is fixed (lib/theme.ts DEFAULT_COPY):
   * operators can't change it, and wording saved before that is ignored.
   */
  alerts?: {
    color?: string;
    background?: string;
  };
}

/** What non-holders may see: everything except the gallery itself. */
export type PublicKeystone = Omit<Keystone, "gallery" | "drops" | "chipRuns" | "chipsSet" | "chipsDeleted"> & { galleryCount: number };

/** One "Add links" batch: chip IDs prefix + start … start + count - 1 (4-digit numbers), opening baseUrl. */
export interface ChipRun {
  prefix: string;
  start: number;
  count: number;
  baseUrl: string;
  createdAt: string;
}

/** Chip IDs a run made, in order. */
export const runChipIds = (r: Pick<ChipRun, "prefix" | "start" | "count">) =>
  Array.from({ length: r.count }, (_, i) => `${r.prefix}${String(r.start + i).padStart(4, "0")}`);

/** Links that exist now, in the order made: every run's chip IDs, once each, without deleted ones. */
export function liveChips(k: Pick<Keystone, "chipRuns" | "chipsDeleted">): { chipId: string; run: ChipRun }[] {
  const out = new Map<string, ChipRun>();
  for (const run of k.chipRuns ?? []) {
    for (const id of runChipIds(run)) {
      const deletedAt = k.chipsDeleted?.[id];
      if (!out.has(id) && !(deletedAt && run.createdAt <= deletedAt)) out.set(id, run);
    }
  }
  return [...out].map(([chipId, run]) => ({ chipId, run }));
}

/** Whether an operator deleted this chip's link and hasn't made it again since. */
export const chipDeleted = (k: Pick<Keystone, "chipRuns" | "chipsDeleted">, chipId: string) =>
  !!k.chipsDeleted?.[chipId] && !liveChips(k).some((c) => c.chipId === chipId);

export function toPublic({ gallery, drops: _d, previousSlugs: _p, chipScope: _c, chipRuns: _r, chipsSet: _s, chipsDeleted: _x, ...rest }: Keystone): PublicKeystone {
  return { ...rest, galleryCount: gallery.filter((g) => !g.dropId).length };
}

export interface Member {
  slug: string;
  /** Wallet the pass was minted to (lowercase). */
  address: string;
  privyUserId: string;
  /** Chip that authorized the claim. One wallet per chip. `unlinked:<address>` when no chip is known (see unlinkedChip). */
  chipId: string;
  claimedAt: string;
  txHash?: string;
  revoked?: boolean;
}

/**
 * Chip id for a member found holding the keystone without a claim record (an
 * operator released them before Release burned, or the token was transferred
 * to them). Unique per wallet, so it fits the one-wallet-per-chip rule; their
 * next tap links the real chip.
 */
export const unlinkedChip = (address: string) => `unlinked:${address.toLowerCase()}`;
export const chipLinked = (chipId: string) => !chipId.startsWith("unlinked:");

export type KeystonePhase = "upcoming" | "live" | "past";

/** Where a dated keystone sits relative to today (calendar days). Null when it has no dates (ongoing). */
export function keystonePhase(
  exp: Pick<Keystone, "startDate" | "endDate">,
  today: string = new Date().toISOString().slice(0, 10)
): KeystonePhase | null {
  if (!exp.startDate) return null;
  const end = exp.endDate || exp.startDate;
  if (today < exp.startDate) return "upcoming";
  if (today > end) return "past";
  return "live";
}

/** "Nov 22, 2026" or "Nov 22 – 24, 2026"; undefined for undated keystones. */
export function formatDates(exp: Pick<Keystone, "startDate" | "endDate">): string | undefined {
  if (!exp.startDate) return undefined;
  const fmt = (d: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
  const start = fmt(exp.startDate, { month: "short", day: "numeric", year: "numeric" });
  if (!exp.endDate || exp.endDate === exp.startDate) return start;
  const sameYear = exp.startDate.slice(0, 4) === exp.endDate.slice(0, 4);
  const sameMonth = sameYear && exp.startDate.slice(5, 7) === exp.endDate.slice(5, 7);
  if (sameMonth) {
    // Built from parts: some ICU builds render {day, year} alone as "2026 (day: 24)".
    const [y, , d1] = exp.startDate.split("-");
    const d2 = exp.endDate.split("-")[2];
    return `${fmt(exp.startDate, { month: "short" })} ${Number(d1)} – ${Number(d2)}, ${y}`;
  }
  return `${fmt(exp.startDate, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })} – ${fmt(exp.endDate, { month: "short", day: "numeric", year: "numeric" })}`;
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** URL name derived from a token name ("ay.llu Live CDMX" → "ay-llu-live-cdmx"). */
export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "");
}

/**
 * Why a keystone's link (/x/<slug>) can no longer change, or null while it still can.
 * Chips are programmed with the link and the contract commits it on chain, so once
 * either exists (or anyone has claimed) moving it would break them.
 */
export function linkLock(exp: Pick<Keystone, "chipsIssuedAt" | "chipScope" | "previousSlugs" | "token">, memberCount = 0): string | null {
  if (exp.chipsIssuedAt) return "Chip links were made with it.";
  if (memberCount > 0) return "Members have claimed it with their chips.";
  if (exp.token.deployTx) return "The deployed contract points to it.";
  if (exp.chipScope || exp.previousSlugs?.length) return "Chips may use an earlier link of this keystone.";
  return null;
}

/** Scope a token's chips are signed and keyed with; stays fixed across renames. */
export function chipScopeOf(exp: Pick<Keystone, "slug" | "chipScope">): string {
  return exp.chipScope ?? exp.slug;
}

/** Placeholder photos until real media is uploaded for a keystone. */
function placeholderGallery(seed: string, count: number): GalleryItem[] {
  const shapes: [number, number][] = [
    [1200, 1600],
    [1600, 1200],
    [1200, 1200],
    [1200, 1800],
    [1600, 1000],
  ];
  return Array.from({ length: count }, (_, i) => {
    const [width, height] = shapes[i % shapes.length];
    return {
      src: `https://picsum.photos/seed/${seed}-${i}/${width}/${height}`,
      alt: `${seed} photo ${i + 1}`,
      width,
      height,
    };
  });
}

// ── Item batches (one physical item → several tokens) ───────────

/**
 * A batch of physical items (wristbands, pins, tickets) from one operator.
 * Every item in the batch carries its own unique chip link to /t/<batch id>,
 * and unlocks every token listed here — all from the same operator. Adding a
 * token later unlocks it on items already handed out; no reprogramming.
 */
export interface ItemBatch {
  id: string;
  operatorId: string;
  name: string;
  /** Token slugs this batch unlocks, in order. The first is where a tap lands. */
  tokens: string[];
  chipSecurity: ChipSecurity;
  createdAt: string;
}

export const ITEM_BATCH_ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** NTAG 424 DNA key scope for a batch — can't collide with token slugs (no "/" allowed there). */
export const itemKeyScope = (batchId: string) => `item-batch/${batchId}`;

/** Chip id recorded on claims made with an item, so one item ↔ one wallet per token. */
export const itemChipId = (batchId: string, chip: string) => `item:${batchId}:${chip}`;

/** Example operators, each with an ongoing and a dated keystone. */
export function exampleOperators(): Operator[] {
  const now = new Date().toISOString();
  return [
    { id: "ay-llu", name: "ay.llu", createdAt: now },
    { id: "goat", name: "GOAT community", createdAt: now },
    { id: "sahar-camp", name: "Sahar Camp", createdAt: now },
  ];
}

const exampleToken = (symbol: string): TokenConfig => ({ standard: "erc721", symbol, minBalance: "1" });

export function exampleKeystones(): Keystone[] {
  return [
    {
      slug: "ayllu-circle",
      operatorId: "ay-llu",
      name: "ay.llu Circle",
      description: "Claim your keystone to unlock studio sessions, behind-the-scenes photos and early drops.",
      palette: ["#F5A524", "#FF5CA8"],
      token: exampleToken("AYLLU"),
      gallery: placeholderGallery("ayllu-circle", 10),
    },
    {
      slug: "ayllu-live-cdmx",
      operatorId: "ay-llu",
      name: "ay.llu Live · Mexico City",
      description: "Tap your wristband to claim the keystone and relive the show through the official photo set.",
      startDate: "2026-09-12",
      location: "Mexico City",
      palette: ["#FF5CA8", "#7B5CFF"],
      token: exampleToken("AYLIVE"),
      gallery: placeholderGallery("ayllu-live-cdmx", 12),
    },
    {
      slug: "goat-members",
      operatorId: "goat",
      name: "GOAT Members",
      description: "Members get the community archive, meetup photos and first access to every GOAT gathering.",
      palette: ["#C8FF2E", "#2EE6FF"],
      token: exampleToken("GOAT"),
      gallery: placeholderGallery("goat-members", 10),
    },
    {
      slug: "goat-summit-2026",
      operatorId: "goat",
      name: "GOAT Summit 2026",
      description: "Attendees claim the summit keystone at the door; photos unlock after the summit.",
      startDate: "2026-11-21",
      endDate: "2026-11-22",
      location: "Los Angeles, CA",
      palette: ["#2EE6FF", "#7B5CFF"],
      token: exampleToken("GSUM26"),
      gallery: placeholderGallery("goat-summit-2026", 8),
    },
    {
      slug: "sahar-family",
      operatorId: "sahar-camp",
      name: "Sahar Camp Family",
      description: "The camp's ongoing keystone: past-year archives, build updates and gatherings between burns.",
      palette: ["#FF7A45", "#7B5CFF"],
      token: exampleToken("SAHAR"),
      gallery: placeholderGallery("sahar-family", 10),
    },
    {
      slug: "sahar-camp-2026",
      operatorId: "sahar-camp",
      name: "Sahar Camp 2026",
      description: "Tap the camp token you were given to claim this year's keystone and the full photo set.",
      startDate: "2026-08-27",
      endDate: "2026-09-03",
      location: "Black Rock Desert, NV",
      palette: ["#FFB547", "#FF7A45"],
      token: exampleToken("SAHAR26"),
      gallery: placeholderGallery("sahar-camp-2026", 14),
    },
  ];
}
