import { randomBytes } from "crypto";
import { handleAuthError, requireKeystoneOperator } from "@/lib/auth";
import { DROP_LIMITS, ORIGINAL_TITLE, cleanDropText } from "@/lib/drops";
import { QR_LIMITS, cleanQrCard, cleanQrFront, cleanQrText, cleanQrUrl, privateGalleryItem, type UploadedItem } from "@/lib/gallery";
import { ORIGINAL_DROP, type Drop, type GalleryItem, type Keystone } from "@/lib/keystones";
import { deletePrivate, resolveGallery } from "@/lib/pinata/private";
import { sanitizeMedia, sanitizeVaultLook } from "@/lib/theme";
import { canonicalSlug, getKeystone, updateKeystone } from "@/lib/store";

type Ctx = { params: Promise<{ slug: string }> };
type QrInput = { url?: unknown; label?: unknown; text?: unknown; front?: unknown; qrCard?: unknown };
type Fail = { error: string };

const ADDRESS_RE = /^0x[0-9a-f]{40}$/;
/** Scheduling more than a year out is almost certainly a typo. */
const MAX_AHEAD_MS = 366 * 86_400_000;

const bad = (f: Fail, status = 400) => Response.json(f, { status });
const isFail = (v: unknown): v is Fail => !!v && typeof v === "object" && "error" in v;
const respond = async (exp: Keystone) => Response.json({ ...exp, gallery: await resolveGallery(exp.gallery) });

/** `sendAt` from the request: missing/null → now; otherwise a valid time up to a year ahead (past times mean now). */
function parseSendAt(value: unknown, now: number): string | Fail {
  if (value === undefined || value === null || value === "") return new Date(now).toISOString();
  const t = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(t)) return { error: "Pick a valid date and time" };
  if (t > now + MAX_AHEAD_MS) return { error: "Schedule drops up to a year ahead" };
  return new Date(Math.max(t, now)).toISOString();
}

/** `members` from the request: missing/null → every holder; otherwise a non-empty list of wallet addresses. */
function parseMembers(value: unknown): string[] | undefined | Fail {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) return { error: "members must be a list" };
  const list = [...new Set(value.map((v) => (typeof v === "string" ? v.toLowerCase() : "")))];
  if (!list.length) return { error: "Pick at least one member" };
  if (list.length > DROP_LIMITS.members) return { error: `Up to ${DROP_LIMITS.members} members per drop` };
  if (list.some((a) => !ADDRESS_RE.test(a))) return { error: "Members are wallet addresses" };
  return list;
}

/** A QR card for the vault, or an error for a bad link. */
function qrItem(q: QrInput): GalleryItem | Fail {
  const url = cleanQrUrl(q.url);
  if (!url) return { error: `QR codes need a full http(s) link, up to ${QR_LIMITS.url} characters` };
  const label = (typeof q.label === "string" ? q.label.trim() : "").slice(0, QR_LIMITS.label) || new URL(url).hostname;
  const text = cleanQrText(q.text);
  const front = cleanQrFront(q.front);
  if (front && "error" in front) return front;
  const qrCard = cleanQrCard(q.qrCard);
  return {
    kind: "qr",
    src: `qr:${randomBytes(6).toString("hex")}`,
    url,
    alt: label,
    width: 1,
    height: 1,
    ...(text ? { text } : {}),
    ...(front ? { front } : {}),
    ...(qrCard ? { qrCard } : {}),
  };
}

/** New vault items from uploaded files (`items`) and QR cards (`qrs`). */
function newItems(items: unknown, qrs: unknown): GalleryItem[] | Fail {
  const files = (Array.isArray(items) ? (items as UploadedItem[]) : []).map(privateGalleryItem);
  if (files.some((g) => !g)) return { error: "Upload failed" };
  const cards = (Array.isArray(qrs) ? (qrs as QrInput[]) : []).map(qrItem);
  const fail = cards.find(isFail);
  if (fail) return fail;
  return [...(files as GalleryItem[]), ...(cards as GalleryItem[])];
}

/** Placeholder photos (no file behind them) go the first time real items arrive, as in /images. */
const real = (g: GalleryItem) => !!g.cid || g.kind === "qr";

/**
 * The original set as a saved drop: created (and the vault's untagged items
 * tagged with it) the first time an operator edits it.
 */
function ensureOriginal(e: Keystone): Drop {
  const found = e.drops?.find((d) => d.id === ORIGINAL_DROP);
  if (found) return found;
  const at = e.createdAt ?? new Date(0).toISOString();
  const drop: Drop = { id: ORIGINAL_DROP, original: true, title: ORIGINAL_TITLE, createdAt: at, sendAt: at };
  e.drops = [...(e.drops ?? []), drop];
  e.gallery = e.gallery.map((g) => (g.dropId ? g : { ...g, dropId: ORIGINAL_DROP }));
  return drop;
}

/**
 * POST { draft?, title?, note?, sendAt?, members?, items?, qrs? } → a new drop.
 *
 * With `draft: true` it's saved as a draft (may be empty): members see
 * nothing until it's committed (PATCH `commit`). Otherwise it's committed
 * right away and needs at least one item.
 *
 * `items` are files the browser already uploaded to Pinata's private network
 * via `/images/sign` (target "gallery"); `qrs` are `{ url, label?, text?, front? }`
 * QR cards. They're added to the end of the vault with the drop's id; holders
 * see them from `sendAt` (missing → now), and only the listed `members`
 * (wallet addresses) when set.
 *
 * With `check: true` it only validates and answers { ok: true }, so the
 * console can catch mistakes before uploading files.
 */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const body = (await req.json().catch(() => ({}))) as {
      draft?: boolean;
      title?: unknown;
      note?: unknown;
      sendAt?: unknown;
      members?: unknown;
      items?: unknown;
      qrs?: unknown;
      check?: boolean;
    };

    const now = Date.now();
    const draft = body.draft === true;
    const sendAt = draft && !body.sendAt ? undefined : parseSendAt(body.sendAt, now);
    if (isFail(sendAt)) return bad(sendAt);
    const members = parseMembers(body.members);
    if (isFail(members)) return bad(members);
    const items = newItems(body.items, body.qrs);
    if (isFail(items)) return bad(items);
    if (body.check) return Response.json({ ok: true });
    if (!draft && !items.length) return bad({ error: "Add at least one photo, clip, audio note or QR code" });

    const title = cleanDropText(body.title, DROP_LIMITS.title);
    const note = cleanDropText(body.note, DROP_LIMITS.note);
    const id = randomBytes(6).toString("hex");
    const drop: Drop = {
      id,
      ...(title ? { title } : {}),
      ...(note ? { note } : {}),
      createdAt: new Date(now).toISOString(),
      // A draft's time is only a plan until it's committed.
      sendAt: sendAt ?? new Date(now).toISOString(),
      ...(members ? { members } : {}),
      ...(draft ? { status: "draft" as const } : {}),
    };
    const exp = await updateKeystone(slug, (e) => {
      if (items.length) e.gallery = [...e.gallery.filter(real), ...items.map((g) => ({ ...g, dropId: id }))];
      e.drops = [...(e.drops ?? []), drop];
    });
    return respond(exp);
  } catch (err) {
    return handleAuthError(err);
  }
}

/**
 * PATCH { id, … } → edit a drop (a draft, a committed one, or the original set):
 *
 *   title, note        text; empty clears it
 *   banner             { src, kind, cid } on public IPFS (from /media), or null to clear
 *   look               its vault's look (background, colors; lib/theme sanitizeVaultLook), or null for standard
 *   sendAt             when members see it (null → now)
 *   members            wallet addresses, or null for every holder
 *   items, qrs         add uploaded files / QR cards to it (as in POST)
 *   remove             vault item keys (`src`) to take out; private files are deleted
 *   commit: true       publish a draft (its sendAt, or now if that has passed)
 *   check: true        validate only (before uploading files)
 */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const body = (await req.json().catch(() => ({}))) as {
      id?: string;
      title?: unknown;
      note?: unknown;
      banner?: unknown;
      look?: unknown;
      sendAt?: unknown;
      members?: unknown;
      items?: unknown;
      qrs?: unknown;
      remove?: unknown;
      commit?: boolean;
      check?: boolean;
    };
    const exp0 = await getKeystone(slug);
    if (!exp0) return bad({ error: "Not found" }, 404);
    const isOriginal = body.id === ORIGINAL_DROP;
    const current = exp0.drops?.find((d) => d.id === body.id);
    if (!current && !(isOriginal && exp0.gallery.some((g) => !g.dropId))) return bad({ error: "Drop not found" }, 404);
    if (body.commit && isOriginal) return bad({ error: "The original set is already out" });

    const now = Date.now();
    const sendAt = body.sendAt !== undefined ? parseSendAt(body.sendAt, now) : undefined;
    if (isFail(sendAt)) return bad(sendAt);
    const members = body.members !== undefined ? parseMembers(body.members) : undefined;
    if (isFail(members)) return bad(members);
    const items = newItems(body.items, body.qrs);
    if (isFail(items)) return bad(items);
    const banner = body.banner === undefined || body.banner === null ? body.banner : sanitizeMedia(body.banner);
    if (banner === undefined && body.banner !== undefined) return bad({ error: "Banner must be an image or looping video" });
    const remove = new Set(Array.isArray(body.remove) ? body.remove.filter((x): x is string => typeof x === "string") : []);
    if (body.check) return Response.json({ ok: true });

    const inDrop = (g: GalleryItem) => (g.dropId ?? ORIGINAL_DROP) === body.id;
    const leaving = exp0.gallery.filter((g) => remove.has(g.src) && inDrop(g));
    if (body.commit && !exp0.gallery.some((g) => inDrop(g) && !remove.has(g.src)) && !items.length) {
      return bad({ error: "Add at least one item before committing" });
    }
    for (const g of leaving) if (g.private && g.pinataId) await deletePrivate(g.pinataId, g.cid);

    const exp = await updateKeystone(slug, (e) => {
      const d = isOriginal ? ensureOriginal(e) : e.drops?.find((x) => x.id === body.id);
      if (!d) return;
      if (body.title !== undefined) {
        const t = cleanDropText(body.title, DROP_LIMITS.title);
        if (t) d.title = t;
        else delete d.title;
      }
      if (body.note !== undefined) {
        const n = cleanDropText(body.note, DROP_LIMITS.note);
        if (n) d.note = n;
        else delete d.note;
      }
      if (banner) d.banner = banner;
      else if (banner === null) delete d.banner;
      if (body.look !== undefined) {
        const look = sanitizeVaultLook(body.look);
        if (look) d.look = look;
        else delete d.look;
      }
      if (body.members !== undefined) {
        if (members) d.members = members as string[];
        else delete d.members;
      }
      if (sendAt) d.sendAt = sendAt;
      if (body.commit) {
        delete d.status;
        // A planned time that has passed means now.
        if (Date.parse(d.sendAt) < now) d.sendAt = new Date(now).toISOString();
      }
      if (remove.size) e.gallery = e.gallery.filter((g) => !(remove.has(g.src) && (g.dropId ?? ORIGINAL_DROP) === d.id));
      if (items.length) e.gallery = [...e.gallery.filter(real), ...items.map((g) => ({ ...g, dropId: d.id }))];
    });
    return respond(exp);
  } catch (err) {
    return handleAuthError(err);
  }
}

/**
 * DELETE { id, keepItems? } → remove a drop. Its items are removed from the
 * vault (and their private files from Pinata) unless `keepItems`, which keeps
 * them as ordinary vault items for every holder.
 */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const { id, keepItems } = (await req.json().catch(() => ({}))) as { id?: string; keepItems?: boolean };
    const exp0 = await getKeystone(slug);
    const inDrop = (g: GalleryItem) => (g.dropId ?? ORIGINAL_DROP) === id;
    if (!exp0 || !(exp0.drops?.some((d) => d.id === id) || exp0.gallery.some(inDrop))) return bad({ error: "Drop not found" }, 404);

    if (!keepItems) {
      for (const g of exp0.gallery) if (inDrop(g) && g.private && g.pinataId) await deletePrivate(g.pinataId, g.cid);
    }
    const exp = await updateKeystone(slug, (e) => {
      e.drops = (e.drops ?? []).filter((d) => d.id !== id);
      if (!e.drops.length) delete e.drops;
      e.gallery = keepItems
        ? e.gallery.map((g) => {
            if (g.dropId !== id) return g;
            const { dropId: _d, ...rest } = g;
            return rest;
          })
        : e.gallery.filter((g) => !inDrop(g));
    });
    return respond(exp);
  } catch (err) {
    return handleAuthError(err);
  }
}
