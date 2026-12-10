import { isAddress } from "viem";
import { handleAuthError, requireKeystoneOperator } from "@/lib/auth";
import { tokenStats } from "@/lib/chain";
import { DATE_RE, SLUG_RE, linkLock } from "@/lib/keystones";
import { keystonePassContent } from "@/lib/passContent";
import { PASS_LIMITS, cleanTraits } from "@/lib/passMetadata";
import { deletePrivate, resolveGallery } from "@/lib/pinata/private";
import { sanitizeTheme } from "@/lib/theme";
import { canonicalSlug, changeSlug, deleteKeystone, getKeystone, getOperator, listMembers, updateKeystone } from "@/lib/store";
import { NETWORKS, deployableNetworks, isNetworkId, tokenNetwork, type NetworkId } from "@/lib/networks";

type Ctx = { params: Promise<{ slug: string }> };

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * GET → full keystone (gallery with signed URLs), token stats, members,
 * `pass`: the metadata it would commit on chain now (or the Details error), and
 * `deployNetworks`: where its operator may deploy a contract.
 */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const exp = await getKeystone(slug);
    if (!exp) return Response.json({ error: "Not found" }, { status: 404 });

    const [stats, members, gallery, pass, operator] = await Promise.all([
      tokenStats(exp.token).catch(() => null),
      listMembers(slug),
      resolveGallery(exp.gallery).catch(() => exp.gallery.map((g) => ({ ...g, key: g.src }))),
      keystonePassContent(exp, req),
      getOperator(exp.operatorId),
    ]);
    return Response.json({ keystone: { ...exp, gallery }, tokenStats: stats, members, pass, deployNetworks: deployableNetworks(operator) });
  } catch (err) {
    return handleAuthError(err);
  }
}

/**
 * PATCH → update details and/or token settings. Only whitelisted fields
 * are applied; gallery images go through ./images. The name never moves the
 * link. `slug` changes the link while linkLock allows it (409 with the reason
 * once chips, a contract or members depend on it); the response carries the
 * current slug.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const body = (await req.json()) as Record<string, any>;

    const str = (v: unknown, max = 500) =>
      typeof v === "string" ? v.trim().slice(0, max) : undefined;

    for (const k of ["startDate", "endDate"] as const) {
      if (body[k] && !DATE_RE.test(body[k])) {
        return Response.json({ error: "Dates must be YYYY-MM-DD" }, { status: 400 });
      }
    }
    if (body.endDate && !body.startDate) {
      return Response.json({ error: "Add a start date before an end date" }, { status: 400 });
    }
    const traits = body.traits === undefined ? undefined : cleanTraits(body.traits);
    if (traits && "error" in traits) return Response.json({ error: traits.error }, { status: 400 });
    if (body.startDate && body.endDate && body.endDate < body.startDate) {
      return Response.json({ error: "The end date can't be before the start date" }, { status: 400 });
    }
    if (body.palette && !(Array.isArray(body.palette) && body.palette.every((c: string) => HEX.test(c)))) {
      return Response.json({ error: "Colors must be #RRGGBB" }, { status: 400 });
    }
    if (body.chipSecurity !== undefined && !["static", "ntag424"].includes(body.chipSecurity)) {
      return Response.json({ error: "Chip security must be static or ntag424" }, { status: 400 });
    }
    const token = body.token as Record<string, any> | undefined;
    if (token?.address && !isAddress(token.address)) {
      return Response.json({ error: "Not a valid contract address" }, { status: 400 });
    }
    if (token?.standard && !["erc20", "erc721"].includes(token.standard)) {
      return Response.json({ error: "Standard must be ERC-20 or ERC-721" }, { status: 400 });
    }
    if (token?.minBalance !== undefined && !/^\d{1,40}$/.test(String(token.minBalance))) {
      return Response.json({ error: "Minimum balance must be a whole number" }, { status: 400 });
    }
    if (token?.network !== undefined) {
      if (!isNetworkId(token.network)) return Response.json({ error: "Network must be demo or mainnet" }, { status: 400 });
      const current = await getKeystone(slug);
      if (current?.token.deployTx && tokenNetwork(current.token) !== token.network) {
        return Response.json({ error: "A contract deployed from the console stays on its network" }, { status: 409 });
      }
      if (current && !deployableNetworks(await getOperator(current.operatorId)).includes(token.network)) {
        return Response.json({ error: `This operator isn't set up for ${NETWORKS[token.network as NetworkId].label}` }, { status: 409 });
      }
    }

    // A new link: checked before anything is saved, applied after the other fields.
    let nextSlug: string | undefined;
    if (body.slug !== undefined && body.slug !== slug) {
      const want = String(body.slug).trim().toLowerCase();
      if (!SLUG_RE.test(want)) return Response.json({ error: "Link: lowercase letters, numbers and dashes only" }, { status: 400 });
      const current = await getKeystone(slug);
      const lock = current && linkLock(current, (await listMembers(slug)).length);
      if (lock) return Response.json({ error: `The link /x/${slug} is permanent. ${lock}` }, { status: 409 });
      if (await getKeystone(want)) return Response.json({ error: `/x/${want} is taken: another keystone uses it as its link or old link` }, { status: 409 });
      nextSlug = want;
    }

    const updated = await updateKeystone(slug, (e) => {
      const name = str(body.name, PASS_LIMITS.name);
      if (name) e.name = name;
      if (body.description !== undefined) e.description = str(body.description, PASS_LIMITS.description) ?? "";
      // The symbol is fixed on chain once a contract is deployed from the console.
      if (body.symbol !== undefined && !e.token.deployTx) {
        const symbol = String(body.symbol).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, PASS_LIMITS.symbol);
        if (symbol) e.token.symbol = symbol;
      }
      if (body.startDate !== undefined) e.startDate = body.startDate || undefined;
      if (body.endDate !== undefined) e.endDate = body.endDate || undefined;
      if (!e.startDate) e.endDate = undefined;
      if (body.location !== undefined) e.location = str(body.location, 80) || undefined;
      if (traits) e.traits = traits.value.length ? traits.value : undefined;
      if (body.palette) e.palette = [body.palette[0], body.palette[1]];
      if (body.tokenImage === null) {
        e.tokenImage = undefined;
        e.tokenImageCid = undefined;
        e.tokenVideo = undefined;
        e.tokenVideoCid = undefined;
      }
      if (body.chipSecurity) e.chipSecurity = body.chipSecurity;
      // Archive hides it from members (pages and claims); restore brings it back as it was.
      if (body.archived === true && !e.archivedAt) e.archivedAt = new Date().toISOString();
      if (body.archived === false) e.archivedAt = undefined;
      // Replaces the whole theme; unknown keys and invalid values are dropped.
      if (body.theme !== undefined) e.theme = sanitizeTheme(body.theme);
      if (token) {
        if ("address" in token && (token.address || undefined) !== e.token.address) {
          e.token.address = token.address || undefined;
          // A linked contract's owner isn't known; the owner check applies to console deploys.
          e.token.owner = undefined;
        }
        if (token.network) e.token.network = token.network;
        if (token.standard) e.token.standard = token.standard;
        if (str(token.symbol, 12)) e.token.symbol = str(token.symbol, 12)!.toUpperCase();
        if (token.minBalance !== undefined) e.token.minBalance = String(token.minBalance);
      }
    });
    if (!nextSlug) return Response.json(updated);
    try {
      return Response.json(await changeSlug(updated.slug, nextSlug));
    } catch (err: any) {
      if (err?.message?.includes("already exists")) {
        return Response.json({ error: `Saved, but /x/${nextSlug} is taken: another keystone uses it` }, { status: 409 });
      }
      throw err;
    }
  } catch (err) {
    return handleAuthError(err);
  }
}

/**
 * DELETE → remove an archived keystone for good: its record, members, item links and
 * private vault files. A contract deployed from the console must be retired first
 * (./retire burns every keystone and gives up ownership) unless `?keepContract=1`,
 * which leaves the contract and its holders' tokens on chain as they are.
 */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const exp = await getKeystone(slug);
    if (!exp) return Response.json({ error: "Not found" }, { status: 404 });
    if (!exp.archivedAt) return Response.json({ error: "Archive the keystone before deleting it" }, { status: 409 });

    const keepContract = new URL(req.url).searchParams.get("keepContract") === "1";
    const consolePass = !!exp.token.address && exp.token.standard === "erc721" && !!exp.token.deployTx;
    if (consolePass && !keepContract && !exp.retired?.renounceTx) {
      return Response.json({ error: "Burn the keystones and close the contract first, or keep the contract" }, { status: 409 });
    }

    await deleteKeystone(slug);
    // Private vault files go too (best effort); public IPFS pins can't be recalled.
    await Promise.all(
      exp.gallery.filter((g) => g.private && g.pinataId).map((g) => deletePrivate(g.pinataId!, g.cid).catch(() => {}))
    );
    return Response.json({ deleted: slug });
  } catch (err) {
    return handleAuthError(err);
  }
}
