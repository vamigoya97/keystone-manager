import { handleAuthError, requireKeystoneOperator } from "@/lib/auth";
import { liveChips, runChipIds, type ChipRun, type Keystone } from "@/lib/keystones";
import { canonicalSlug, ClaimBusyError, getKeystone, listMembers, updateKeystone, withClaimLock } from "@/lib/store";
import { chipUrl } from "@/lib/tap";

/**
 * Static chip links for a keystone. Every batch made is saved (Keystone.chipRuns), so the
 * console keeps listing them; URLs are rebuilt from the chip ID each time (they're signed
 * with TAP_SECRET, and re-signing the same chip ID gives the same URL).
 *
 * GET                                  → { links, runs }
 * POST { prefix, start, count, baseUrl } → adds a batch, e.g. "GEN-", 1, 3 → GEN-0001 … GEN-0003,
 *   skipping chip IDs that already have a link; → { links, runs, added, skipped }
 * PATCH { chipIds, set }               → marks links as set to a physical keystone (or not); → { links, runs }
 * DELETE { chipIds }                   → deletes New links (not marked as set, not claimed): they leave the list
 *   and stop working. Adding the same chip ID again brings it back; → { links, runs }
 */

type Link = { chipId: string; url: string; createdAt: string; setAt?: string };

const allLinks = (exp: Keystone): Link[] =>
  liveChips(exp).map(({ chipId, run }) => ({ chipId, url: chipUrl(exp, chipId, run.baseUrl), createdAt: run.createdAt, setAt: exp.chipsSet?.[chipId] }));

const tapSecretError = (err: any) =>
  err?.message?.includes("TAP_SECRET") ? Response.json({ error: err.message }, { status: 500 }) : null;

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const slug = await canonicalSlug((await params).slug);
    const { exp } = await requireKeystoneOperator(req, slug);
    return Response.json({ links: allLinks(exp), runs: exp.chipRuns ?? [] });
  } catch (err: any) {
    return tapSecretError(err) ?? handleAuthError(err);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const { chipIds, set } = (await req.json()) as { chipIds?: unknown; set?: unknown };
    if (!Array.isArray(chipIds) || !chipIds.length || typeof set !== "boolean") {
      return Response.json({ error: "Choose links and whether they're set" }, { status: 400 });
    }
    const chosen = new Set(chipIds);
    const at = new Date().toISOString();
    const updated = await updateKeystone(slug, (e) => {
      const next = { ...e.chipsSet };
      // Only chip IDs this keystone has links for.
      for (const { chipId: id } of liveChips(e)) {
        if (!chosen.has(id)) continue;
        if (set) next[id] ??= at;
        else delete next[id];
      }
      e.chipsSet = next;
    });
    return Response.json({ links: allLinks(updated), runs: updated.chipRuns ?? [] });
  } catch (err: any) {
    return tapSecretError(err) ?? handleAuthError(err);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const slug = await canonicalSlug((await params).slug);
    const { exp } = await requireKeystoneOperator(req, slug);
    const { chipIds } = (await req.json()) as { chipIds?: unknown };
    const chosen = new Set(Array.isArray(chipIds) ? chipIds : []);
    const ids = liveChips(exp).map((c) => c.chipId).filter((id) => chosen.has(id));
    if (!ids.length) return Response.json({ error: "Those links aren't in the list any more. Reload to see the current ones." }, { status: 400 });

    // Same locks as a claim, so a link can't be claimed and deleted at once.
    return await withClaimLock(ids.map((id) => `chip:${slug}:${id}`), async () => {
      const claimed = new Set((await listMembers(slug)).map((m) => m.chipId));
      const taken = ids.filter((id) => claimed.has(id));
      if (taken.length) {
        return Response.json({ error: `${taken.join(", ")} already claimed by a member. Only New links can be deleted.` }, { status: 409 });
      }
      // Read again: one may have been marked as set since this page loaded.
      const onKeystone = (await getKeystone(slug))?.chipsSet ?? {};
      const set = ids.filter((id) => onKeystone[id]);
      if (set.length) {
        return Response.json({ error: `${set.join(", ")} marked as set. Only New links can be deleted, so undo set first.` }, { status: 409 });
      }
      const updated = await updateKeystone(slug, (e) => {
        const at = new Date().toISOString();
        e.chipsDeleted = { ...e.chipsDeleted, ...Object.fromEntries(ids.map((id) => [id, at])) };
      });
      return Response.json({ links: allLinks(updated), runs: updated.chipRuns ?? [] });
    });
  } catch (err: any) {
    if (err instanceof ClaimBusyError) return Response.json({ error: "Someone is claiming one of these right now. Try again in a moment." }, { status: 409 });
    return tapSecretError(err) ?? handleAuthError(err);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const slug = await canonicalSlug((await params).slug);
    const { exp } = await requireKeystoneOperator(req, slug);

    const body = (await req.json()) as { prefix?: string; start?: number; count?: number; baseUrl?: string };
    const prefix = (body.prefix ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20);
    const start = Math.max(0, Math.floor(Number(body.start) || 1));
    const count = Math.min(1000, Math.max(1, Math.floor(Number(body.count) || 1)));
    const baseUrl = body.baseUrl || new URL(req.url).origin;
    try {
      new URL(baseUrl);
    } catch {
      return Response.json({ error: "Base URL is not valid" }, { status: 400 });
    }

    const existing = new Set(allLinks(exp).map((l) => l.chipId));
    const ids = runChipIds({ prefix, start, count });
    const added = ids.filter((id) => !existing.has(id)).length;
    if (added === 0) {
      return Response.json({ error: `${ids[0]}${ids.length > 1 ? ` to ${ids[ids.length - 1]}` : ""} already have links. Start after the last number.` }, { status: 400 });
    }
    // Fail before saving if links can't be signed (TAP_SECRET missing).
    chipUrl(exp, ids[0], baseUrl);

    const run: ChipRun = { prefix, start, count, baseUrl, createdAt: new Date().toISOString() };
    // Chips will carry /x/<slug>: from now on the link can't change.
    const updated = await updateKeystone(slug, (e) => {
      e.chipsIssuedAt ??= run.createdAt;
      e.chipRuns = [...(e.chipRuns ?? []), run];
    });
    const next = updated ?? { ...exp, chipRuns: [...(exp.chipRuns ?? []), run] };
    return Response.json({ links: allLinks(next), runs: next.chipRuns ?? [], added, skipped: count - added });
  } catch (err: any) {
    return tapSecretError(err) ?? handleAuthError(err);
  }
}
