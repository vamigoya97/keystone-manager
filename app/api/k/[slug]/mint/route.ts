import type { Address } from "viem";
import { getUser, handleAuthError } from "@/lib/auth";
import { chipDeleted, chipLinked } from "@/lib/keystones";
import { checkAccess } from "@/lib/access";
import { mintTo } from "@/lib/chain";
import { keystoneSigner } from "@/lib/signer";
import { ClaimBusyError, findMember, getMemberKeystone, upsertMember, canonicalSlug, withClaimLock } from "@/lib/store";
import { getTapSession } from "@/lib/tap";

/**
 * POST /api/k/:slug/mint   (Authorization: Bearer <privy token>)
 *
 * Mints the keystone to the signed-in user's wallet.
 * The operator's wallet on the keystone's network signs and pays all gas — the user pays nothing.
 *
 * Rules:
 *  - requires a claim session from a chip tap
 *  - one wallet per chip (operators can release a chip in /manager)
 *  - revoked members can't re-claim
 *  - idempotent for existing holders
 *  - one claim at a time per item and per wallet: the checks and the mint run
 *    under a claim lock, so a double tap or two phones can't both mint
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const slug = await canonicalSlug((await params).slug);
    const exp = await getMemberKeystone(slug);
    if (!exp) return Response.json({ error: "Unknown keystone" }, { status: 404 });

    const tap = await getTapSession(exp);
    if (!tap) {
      return Response.json({ error: "Tap your item to secure this keystone" }, { status: 403 });
    }

    const user = await getUser(req);
    const address = user.wallets[0];
    if (!address) {
      // New accounts get their wallet a moment after sign-in; the claim screen retries on this code.
      return Response.json({ error: "No wallet on this account yet — try again", code: "no-wallet" }, { status: 409 });
    }

    // Everything from here to the saved member runs under the lock, so the checks still hold when the mint lands.
    return await withClaimLock(
      [`chip:${slug}:${tap.chipId}`, `wallet:${slug}:${address.toLowerCase()}`],
      async () => {
        // The link may have been deleted since the keystone was read above.
        const now = await getMemberKeystone(slug);
        if (!now || chipDeleted(now, tap.chipId)) {
          return Response.json({ error: "This link is no longer active" }, { status: 410 });
        }

        const chipOwner = await findMember(slug, { chipId: tap.chipId });
        if (chipOwner && chipOwner.privyUserId !== user.userId) {
          return Response.json(
            { error: "This item's keystone has already been secured by another account" },
            { status: 409 }
          );
        }

        const access = await checkAccess(exp, user);
        if (access.revoked) {
          return Response.json({ error: "Access to this keystone was revoked" }, { status: 403 });
        }

        // A returning member keeps the chip they originally claimed with.
        const existing = await findMember(slug, { privyUserId: user.userId });

        const record = {
          slug,
          address: existing?.address ?? address,
          privyUserId: user.userId,
          // A record saved without a chip (see listHolder) takes the one they just tapped.
          chipId: existing && chipLinked(existing.chipId) ? existing.chipId : tap.chipId,
          claimedAt: existing?.claimedAt ?? new Date().toISOString(),
        };

        if (access.holder) {
          await upsertMember(record);
          return Response.json({ alreadyHolder: true });
        }

        // No contract yet: exercise the flow locally without chain calls.
        if (!exp.token.address) {
          if (process.env.NODE_ENV === "production") {
            return Response.json({ error: "This keystone's contract isn't set up yet" }, { status: 503 });
          }
          await upsertMember(record);
          return Response.json({ demo: true });
        }

        const { hash, explorerUrl } = await mintTo(await keystoneSigner(exp), exp.token, record.address as Address);
        await upsertMember({ ...record, txHash: hash });
        return Response.json({ hash, explorerUrl });
      }
    );
  } catch (err: any) {
    // Wallet setup problems are for operators; members get a plain message.
    if (err instanceof Error && (err as { userFacing?: boolean }).userFacing) {
      console.error("Mint blocked by wallet setup:", err.message);
      return Response.json({ error: "This keystone can't be secured right now. Try again later." }, { status: 503 });
    }
    if (err instanceof ClaimBusyError) {
      return Response.json({ error: "This item is already being secured. Try again in a moment." }, { status: 409 });
    }
    if (err?.shortMessage) {
      console.error("Mint failed:", err.shortMessage);
      return Response.json({ error: err.shortMessage }, { status: 502 });
    }
    return handleAuthError(err);
  }
}
