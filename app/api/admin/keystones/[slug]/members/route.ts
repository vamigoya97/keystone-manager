import type { Address } from "viem";
import { handleAuthError, memberContacts, requireKeystoneOperator } from "@/lib/auth";
import { burnPass, passTokensOf } from "@/lib/chain";
import { keystoneSigner } from "@/lib/signer";
import { tokenNetwork } from "@/lib/networks";
import { chipLinked } from "@/lib/keystones";
import { getKeystone, listMembers, removeMember, setMemberRevoked, updateKeystone, canonicalSlug } from "@/lib/store";

/**
 * GET → { contacts: { [wallet]: { phone?, email? } }, failed }
 * The phone and/or email each member signed in with, read from Privy (never stored here).
 * Apart from the keystone itself so a slow lookup doesn't hold up the console.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const members = await listMembers(slug);
    const { contacts, failed } = await memberContacts(members.map((m) => m.privyUserId));
    const byWallet = Object.fromEntries(members.flatMap((m) => { const c = contacts.get(m.privyUserId); return c?.phone || c?.email ? [[m.address, c]] : []; }));
    return Response.json({ contacts: byWallet, failed }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleAuthError(err);
  }
}

/**
 * PATCH { address, action }
 *   revoke  → block gallery access, and burn their keystone on chain when the
 *             contract was deployed from the console (the operator wallet pays).
 *             Access is blocked first, so a failed burn still leaves them revoked;
 *             the response then carries `burnError`.
 *   restore → undo a revoke. A burned keystone isn't brought back: they tap their
 *             item to secure a new one.
 *   release → delete the record, freeing their chip for another wallet. Their
 *             keystone is burned first (console-deployed contracts), since vault
 *             access follows the token: a kept token would keep them in the vault
 *             while the console no longer lists them. A failed burn keeps the
 *             record, so the operator can retry.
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
    // Burns every keystone the wallet holds, when the console deployed the contract.
    const burn = async (): Promise<{ links?: string[]; error?: string }> => {
      const exp = await getKeystone(slug);
      if (!(exp?.token.address && exp.token.standard === "erc721" && exp.token.deployTx)) return {};
      const links: string[] = [];
      try {
        const ids = await passTokensOf(tokenNetwork(exp.token), exp.token.address, addr as Address);
        if (ids.length) {
          // Checks the operator's wallet still owns the contract.
          const signer = await keystoneSigner(exp);
          for (const id of ids) links.push((await burnPass(signer, exp.token.address, id)).explorerUrl);
        }
        return { links };
      } catch (err: any) {
        return { links, error: err?.shortMessage ?? err?.message ?? "the network didn't respond" };
      }
    };
    if (action === "revoke") {
      await setMemberRevoked(slug, addr, true);
      const r = await burn();
      burned = r.links;
      if (r.error) burnError = `Revoked, but the keystone wasn't burned: ${r.error}. Revoke again to retry the burn.`;
    } else if (action === "restore") await setMemberRevoked(slug, addr, false);
    else if (action === "release") {
      const r = await burn();
      burned = r.links;
      if (r.error) burnError = `Not released: their keystone wasn't burned (${r.error}), so they'd keep vault access. Release again to retry.`;
      else {
        const chipId = (await listMembers(slug)).find((m) => m.address === addr)?.chipId;
        await removeMember(slug, addr);
        // Their item was tapped, so its link is on a keystone: it goes back to "set", not to "new".
        if (chipId && chipLinked(chipId)) {
          await updateKeystone(slug, (e) => { e.chipsSet = { ...e.chipsSet, [chipId]: e.chipsSet?.[chipId] ?? new Date().toISOString() }; });
        }
      }
    } else return Response.json({ error: "Unknown action" }, { status: 400 });

    return Response.json({ members: await listMembers(slug), burned, burnError });
  } catch (err) {
    return handleAuthError(err);
  }
}
