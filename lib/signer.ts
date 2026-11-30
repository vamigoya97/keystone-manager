import type { Keystone, Operator } from "./keystones";
import { NETWORKS, deployableNetworks, operatorNetworks, tokenNetwork, type NetworkId } from "./networks";
import { getOperator } from "./store";
import { walletAddress, type Signer } from "./chain";

/**
 * Which operator wallet signs for a keystone. Server-only.
 *
 * Each operator names one wallet variable per network (lib/networks). Contracts
 * are owned by the wallet that deployed them, so writes to an existing contract
 * check the configured wallet still has the owner's address. Swapping an
 * operator's wallet can't silently send transactions that would revert.
 */

/** A wallet problem the console should show as-is (409), not as a server error. */
export class SignerError extends Error {
  readonly userFacing = true;
}

function walletFor(op: Operator | undefined, network: NetworkId, operatorId: string): Signer {
  const cfg = operatorNetworks(op)[network];
  if (!cfg.wallet) {
    throw new SignerError(`${op?.name ?? operatorId} has no ${NETWORKS[network].label} wallet. Add one under Networks & wallets.`);
  }
  return { network, wallet: cfg.wallet };
}

/** Signer for writes to a keystone's existing contract (mint, metadata, transfers). */
export async function keystoneSigner(exp: Keystone): Promise<Signer> {
  const network = tokenNetwork(exp.token);
  const signer = walletFor(await getOperator(exp.operatorId), network, exp.operatorId);
  const owner = exp.token.owner;
  if (owner) {
    const address = await walletAddress(signer);
    if (address.toLowerCase() !== owner.toLowerCase()) {
      throw new SignerError(
        `This contract is owned by ${owner}, but the ${NETWORKS[network].label} wallet (${signer.wallet}) is ${address}. Point the operator back at the owner's wallet to make changes or mint.`
      );
    }
  }
  return signer;
}

/** Signer for deploying a new contract on `network`; the operator must have that network turned on. */
export async function deploySigner(exp: Keystone, network: NetworkId): Promise<Signer> {
  const op = await getOperator(exp.operatorId);
  if (!deployableNetworks(op).includes(network)) {
    throw new SignerError(`${op?.name ?? exp.operatorId} isn't set up to deploy on ${NETWORKS[network].label}.`);
  }
  return walletFor(op, network, exp.operatorId);
}
