import { zeroAddress } from "viem";
import { handleAuthError, requireKeystoneOperator } from "@/lib/auth";
import { burnPass, passHoldings, renouncePass } from "@/lib/chain";
import { canonicalSlug, getKeystone, updateKeystone } from "@/lib/store";
import { keystoneSigner } from "@/lib/signer";
import { NETWORKS, tokenNetwork } from "@/lib/networks";

/** Burns per request, so each one finishes well inside a serverless time limit. */
const BATCH = 5;

/**
 * Before deleting an archived keystone whose KeystonePass was deployed from the
 * console, take it off chain as far as a contract allows:
 *
 * GET  → { onchain, total, owned, done }: what's left to do (no writes).
 * POST → burns up to BATCH live keystones from the operator wallet; once none are
 *        left, renounces ownership so nobody can mint or change the contract again.
 *        Returns { burned, remaining, done, txs }. Call again until done.
 *
 * The contract's code stays on chain (contracts can't be erased), but with no
 * tokens and no owner it's inert. Linked contracts the console didn't deploy
 * aren't touched: `onchain` is false.
 */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const exp = await archived(req, params);
    if (exp instanceof Response) return exp;
    if (!isConsolePass(exp)) return Response.json({ onchain: false, done: true });
    const { ids, owner } = await passHoldings(tokenNetwork(exp.token), exp.token.address!);
    const owned = owner !== zeroAddress;
    return Response.json({ onchain: true, total: ids.length, owned, done: !owned });
  } catch (err) {
    return chainError(err);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  try {
    const exp = await archived(req, params);
    if (exp instanceof Response) return exp;
    if (!isConsolePass(exp)) return Response.json({ onchain: false, done: true, burned: 0, remaining: 0, txs: [] });

    const address = exp.token.address!;
    const network = tokenNetwork(exp.token);
    const { ids, owner } = await passHoldings(network, address);
    if (owner === zeroAddress) return Response.json({ onchain: true, done: true, burned: 0, remaining: 0, txs: [] });

    // Checks the operator's wallet is still the contract's owner.
    const signer = await keystoneSigner(exp);
    const txs: string[] = [];
    let burned = 0;
    try {
      for (const id of ids.slice(0, BATCH)) {
        txs.push((await burnPass(signer, address, id)).explorerUrl);
        burned++;
      }
    } finally {
      if (burned) await updateKeystone(exp.slug, (e) => { e.retired = { ...e.retired, burned: (e.retired?.burned ?? 0) + burned }; });
    }

    const remaining = ids.length - burned;
    if (remaining === 0) {
      const { hash, explorerUrl } = await renouncePass(signer, address);
      txs.push(explorerUrl);
      await updateKeystone(exp.slug, (e) => { e.retired = { burned: e.retired?.burned ?? 0, renounceTx: hash }; });
    }
    return Response.json({ onchain: true, done: remaining === 0, burned, remaining, txs, network: NETWORKS[network].label });
  } catch (err) {
    return chainError(err);
  }
}

type Ctx = { params: Promise<{ slug: string }> };

async function archived(req: Request, params: Ctx["params"]) {
  const slug = await canonicalSlug((await params).slug);
  await requireKeystoneOperator(req, slug);
  const exp = await getKeystone(slug);
  if (!exp) return Response.json({ error: "Not found" }, { status: 404 });
  if (!exp.archivedAt) return Response.json({ error: "Archive the keystone before deleting it" }, { status: 409 });
  return exp;
}

/** A KeystonePass deployed from the console (so its owner is an operator wallet). */
const isConsolePass = (exp: { token: { address?: string; standard: string; deployTx?: string } }) =>
  !!exp.token.address && exp.token.standard === "erc721" && !!exp.token.deployTx;

function chainError(err: unknown) {
  const e = err as { shortMessage?: string };
  if (e?.shortMessage) return Response.json({ error: e.shortMessage }, { status: 502 });
  return handleAuthError(err);
}
