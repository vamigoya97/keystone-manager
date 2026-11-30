import { handleAuthError, requireKeystoneOperator } from "@/lib/auth";
import { deployKeystonePass, estimatePassDeploy, type PassDeploy } from "@/lib/chain";
import { keystonePassContent } from "@/lib/passContent";
import { getKeystone, getOperator, updateKeystone, canonicalSlug } from "@/lib/store";
import { deploySigner } from "@/lib/signer";
import { NETWORKS, deployableNetworks, isNetworkId } from "@/lib/networks";

/**
 * POST /api/admin/keystones/:slug/deploy   { network, freeze, transferable, estimateOnly?, confirmMainnet? }
 *
 * Deploys a KeystonePass (ERC-721, operator-only minting, no price) on `network`
 * ("demo" or "mainnet", one the keystone's operator has turned on) from that
 * operator's wallet for the network, which then owns the contract. Mainnet
 * deploys also need `confirmMainnet: true`. Deploying again replaces the contract,
 * which is also how a keystone moves from demo to mainnet. Everything it commits (name, symbol, description, image,
 * external_url, background_color, animation_url, attributes) is
 * built from the keystone's saved Details, so there's one source of truth.
 * Keystones are non-transferable (soulbound) unless `transferable: true` is sent.
 * With estimateOnly, returns the gas cost instead of deploying.
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const slug = await canonicalSlug((await params).slug);
    await requireKeystoneOperator(req, slug);
    const exp = await getKeystone(slug);
    if (!exp) return Response.json({ error: "Not found" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    // Default to the operator's only network when it has just one; otherwise it must be chosen.
    const allowed = deployableNetworks(await getOperator(exp.operatorId));
    const network = body.network === undefined && allowed.length === 1 ? allowed[0] : body.network;
    if (!isNetworkId(network)) return Response.json({ error: "Choose a network: demo or mainnet" }, { status: 400 });
    const signer = await deploySigner(exp, network);
    const content = await keystonePassContent(exp, req);
    if ("error" in content) return Response.json({ error: content.error }, { status: 400 });

    const pass: PassDeploy = {
      ...content,
      freeze: body.freeze === true,
      // Soulbound by default; transfers need an explicit opt-in.
      transferable: body.transferable === true,
    };
    if (body.estimateOnly) {
      return Response.json({ estimate: await estimatePassDeploy(signer, pass), image: pass.metadata.image });
    }
    if (network === "mainnet" && body.confirmMainnet !== true) {
      return Response.json({ error: `Confirm deploying to ${NETWORKS.mainnet.chainName} mainnet (real ETH)` }, { status: 400 });
    }

    const { address, owner, hash, explorerUrl } = await deployKeystonePass(signer, pass);
    const updated = await updateKeystone(slug, (e) => {
      e.token = { address, standard: "erc721", symbol: pass.symbol, minBalance: "1", deployTx: hash, network, owner };
    });
    return Response.json({ keystone: updated, hash, explorerUrl });
  } catch (err: any) {
    if (err?.shortMessage) {
      return Response.json({ error: err.shortMessage }, { status: 502 });
    }
    return handleAuthError(err);
  }
}
