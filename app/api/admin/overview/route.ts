import { handleAuthError, requireOperator } from "@/lib/auth";
import { walletInfo } from "@/lib/chain";
import { NETWORK_IDS, operatorNetworks } from "@/lib/networks";
import { keystonePhase } from "@/lib/keystones";
import { listKeystones, listItemBatches, listMembers, listOperators } from "@/lib/store";

/**
 * GET /api/admin/overview
 * → operators, every keystone (with member counts and date phase), item batches, and each
 *   operator's wallet per network (address, balance, mints left) under `wallets[operatorId][network]`.
 */
export async function GET(req: Request) {
  try {
    await requireOperator(req);
    const keystones = await Promise.all(
      (await listKeystones()).map(async (exp) => ({
        ...exp,
        phase: keystonePhase(exp),
        memberCount: (await listMembers(exp.slug)).filter((m) => !m.revoked).length,
      }))
    );
    const operators = await listOperators();
    const wallets = Object.fromEntries(
      await Promise.all(
        operators.map(async (op) => {
          const nets = operatorNetworks(op);
          const entries = await Promise.all(
            NETWORK_IDS.filter((n) => nets[n].wallet).map(async (network) => {
              const wallet = nets[network].wallet!;
              const info = await walletInfo({ network, wallet }).catch((err: Error) => ({
                network,
                wallet,
                error: (err as { userFacing?: boolean }).userFacing ? err.message : "Could not reach the network",
              }));
              return [network, info] as const;
            })
          );
          return [op.id, Object.fromEntries(entries)] as const;
        })
      )
    );
    return Response.json({ operators, keystones, itemBatches: await listItemBatches(), wallets });
  } catch (err) {
    return handleAuthError(err);
  }
}
