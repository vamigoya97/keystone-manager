import { ORIGINAL_DROP, type Drop, type GalleryItem, type Keystone, type MemberDrop } from "./keystones";
import { memberItem } from "./gallery";

/**
 * Media drops (Keystone.drops): what each member may see, and limits.
 * Client-safe: the console's Drops tab and the vault use these too.
 */

export const DROP_LIMITS = { title: 80, note: 280, members: 500 } as const;

/** Has the drop gone out? */
export const dropIsOut = (drop: Pick<Drop, "sendAt">, now = Date.now()) => Date.parse(drop.sendAt) <= now;

/** Is the drop committed and out, and for one of these wallets (or every holder)? */
export function dropVisibleTo(drop: Drop, wallets: string[], now = Date.now()): boolean {
  if (drop.status === "draft" || !dropIsOut(drop, now)) return false;
  if (!drop.members) return true;
  const mine = new Set(wallets.map((w) => w.toLowerCase()));
  return drop.members.some((m) => mine.has(m));
}

/**
 * The vault as one member sees it: items from drafts, drops that aren't out
 * yet, or drops that aren't for them are left out. `drops` lists every vault
 * they can open (the member Drops window), including the original set. Items whose drop was deleted stay (they're
 * ordinary vault items then). Drops come newest first.
 */
export function memberVault(
  exp: Pick<Keystone, "gallery" | "drops" | "createdAt">,
  wallets: string[],
  now = Date.now()
): { gallery: GalleryItem[]; drops: MemberDrop[] } {
  const all = exp.drops ?? [];
  const visible = all.filter((d) => dropVisibleTo(d, wallets, now));
  const hidden = new Set(all.filter((d) => !visible.includes(d)).map((d) => d.id));
  return {
    // File names stay in the console: members get the operator's titles only.
    gallery: exp.gallery.filter((g) => !g.dropId || !hidden.has(g.dropId)).map(memberItem),
    // Every vault the member can open, newest first, the original set last (never New).
    drops: [
      ...visible.filter((d) => !d.original).sort((a, b) => b.sendAt.localeCompare(a.sendAt)),
      ...visible.filter((d) => d.original),
      ...(!visible.some((d) => d.original) && exp.gallery.some((g) => !g.dropId) ? [originalStandIn(exp)] : []),
    ].map(toMemberDrop),
  };
}

const toMemberDrop = ({ id, title, note, sendAt, banner, original, look }: Drop): MemberDrop => ({
  id,
  sendAt,
  ...(title ? { title } : {}),
  ...(note ? { note } : {}),
  ...(banner ? { banner } : {}),
  ...(original ? { original: true } : {}),
  ...(look ? { look } : {}),
});

/** The original set before an operator has edited it (no saved record). */
function originalStandIn(exp: Pick<Keystone, "createdAt">): Drop {
  const at = exp.createdAt ?? new Date(0).toISOString();
  return { id: ORIGINAL_DROP, original: true, title: ORIGINAL_TITLE, createdAt: at, sendAt: at };
}

/** Title or note: trimmed, no control characters, at most `max` characters. */
export function cleanDropText(value: unknown, max: number): string | undefined {
  const v = typeof value === "string" ? value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
  return v || undefined;
}

/** "Nov 30, 2026, 4:05 PM" in the viewer's time zone. */
export function formatDropTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// ── Seen drops (member side) ────────────────────────────────────

const SEEN_KEY = (slug: string) => `drops.seen.${slug}`;

/** Drop ids this browser has already shown in the vault. */
export function seenDrops(slug: string): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY(slug));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function markDropsSeen(slug: string, ids: string[]) {
  if (!ids.length) return;
  try {
    const seen = seenDrops(slug);
    ids.forEach((id) => seen.add(id));
    localStorage.setItem(SEEN_KEY(slug), JSON.stringify([...seen].slice(-200)));
  } catch {
    // Private mode or storage full: drops just show as new again next time.
  }
}

/** Drops older than this never show as new, even if this browser hasn't seen them. */
export const NEW_FOR_MS = 30 * 86_400_000;

/**
 * The member's drops that should carry the "New" marker in this visit: not
 * yet seen in this browser, recent, and sent after they claimed (so a new
 * member's vault isn't all marked New). `claimedAt` is unknown for holders
 * who got the token by transfer; then only the age limit applies.
 */
export function newDropIds(slug: string, drops: MemberDrop[], claimedAt?: string | null, now = Date.now()): string[] {
  const seen = seenDrops(slug);
  const since = claimedAt ? Date.parse(claimedAt) : 0;
  return drops
    .filter((d) => {
      const t = Date.parse(d.sendAt);
      return !d.original && !seen.has(d.id) && now - t < NEW_FOR_MS && t > since;
    })
    .map((d) => d.id);
}

/** Heading for an untitled drop. */
export const UNTITLED_DROP = "New in the vault";

/** Which drop a vault item belongs to: its dropId, or the original set. */
export const itemDrop = (g: Pick<GalleryItem, "dropId">) => g.dropId ?? ORIGINAL_DROP;

/**
 * The console's list of drops, newest first, with the original set last: its
 * saved record when it has been edited, else a stand-in when the vault has
 * items from before drops. Drafts come first.
 */
export function consoleDrops(exp: Pick<Keystone, "gallery" | "drops" | "createdAt">): Drop[] {
  const saved = exp.drops ?? [];
  const hasOriginal = saved.some((d) => d.id === ORIGINAL_DROP);
  const untagged = exp.gallery.some((g) => !g.dropId);
  const original: Drop[] = !hasOriginal && untagged ? [originalStandIn(exp)] : [];
  const rank = (d: Drop) => (d.status === "draft" ? 0 : d.original ? 2 : 1);
  return [...saved, ...original].sort((a, b) => rank(a) - rank(b) || b.sendAt.localeCompare(a.sendAt) || b.createdAt.localeCompare(a.createdAt));
}

export const ORIGINAL_TITLE = "Original set";
