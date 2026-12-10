import type { Address } from "viem";
import { handleAuthError, requireKeystoneOperator } from "@/lib/auth";
import { burnPass, passTokensOf } from "@/lib/chain";
import { keystoneSigner } from "@/lib/signer";
import { tokenNetwork } from "@/lib/networks";
import { getKeystone, listMembers, removeMember, setMemberRevoked, canonicalSlug } from "@/lib/store";

/**
 * PATCH { address, action }
 *   revoke  → block gallery access, and burn their keystone on chain when the
 *             contract was deployed from the console (the operator wallet pays).
 *             Access is blocked first, so a failed burn still leaves them revoked;
 *             the response then carries `burnError`.
 *   restore → undo a revoke. A burned keystone isn't brought back: they tap their
 *             item to secure a new one.
 *   release → delete the record, freeing their chip for another wallet
 *
 * → { members, burned?: explorer links, burnError? }
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const { address, action } = (await req.json()) as { address?: string; action?: string };
    if (!address) return Response.json({ error: "address required" }, { status: 400 });

    const addr = address.toLowerCase();
    let burned: string[] | undefined;
    let burnError: string | undefined;
    if (action === "revoke") {
      await setMemberRevoked(slug, addr, true);
      const exp = await getKeystone(slug);
      if (exp?.token.address && exp.token.standard === "erc721" && exp.token.deployTx) {
        burned = [];
        try {
          const ids = await passTokensOf(tokenNetwork(exp.token), exp.token.address, addr as Address);
          if (ids.length) {
            // Checks the operator's wallet still owns the contract.
            const signer = await keystoneSigner(exp);
            for (const id of ids) burned.push((await burnPass(signer, exp.token.address, id)).explorerUrl);
          }
        } catch (err: any) {
          burnError = `Revoked, but the keystone wasn't burned: ${err?.shortMessage ?? err?.message ?? "the network didn't respond"}. Revoke again to retry the burn.`;
        }
      }
    } else if (action === "restore") await setMemberRevoked(slug, addr, false);
    else if (action === "release") await removeMember(slug, addr);
    else return Response.json({ error: "Unknown action" }, { status: 400 });

    return Response.json({ members: await listMembers(slug), burned, burnError });
  } catch (err) {
    return handleAuthError(err);
  }
}
