import { getUser, handleAuthError } from "@/lib/auth";
import { checkAccess, listHolder } from "@/lib/access";
import { memberVault } from "@/lib/drops";
import { resolveGallery } from "@/lib/pinata/private";
import { getMemberKeystone } from "@/lib/store";

/**
 * GET /api/k/:slug/access   (Authorization: Bearer <privy token>)
 *
 * → { holder, revoked, gallery?, drops?, claimedAt? } — gallery and drops are only
 * included for holders, with private files as 1-hour signed URLs, so nobody
 * else can see them. Items from media drops that aren't out yet, or that
 * went to other members, are left out.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const exp = await getMemberKeystone((await params).slug);
    if (!exp) return Response.json({ error: "Unknown keystone" }, { status: 404 });

    const user = await getUser(req);
    const access = await checkAccess(exp, user);
    if (!access.holder) return Response.json(access);

    // Also saves a record for a holder the console doesn't list yet.
    const member = await listHolder(exp, user).catch((err) => {
      console.error("Couldn't save a record for an unlisted holder:", err);
      return undefined;
    });
    const wallets = member ? [...user.wallets, member.address] : user.wallets;
    const { gallery, drops } = memberVault(exp, wallets);
    // When they claimed: drops from before then aren't new to them.
    return Response.json({ ...access, gallery: await resolveGallery(gallery), drops, claimedAt: member?.claimedAt ?? null });
  } catch (err) {
    return handleAuthError(err);
  }
}
