import { privateKeyToAccount } from "viem/accounts";
import { createWalletClient, createPublicClient, http, type Account, type Chain, type PublicClient, type Transport, type WalletClient } from "viem";
import { base, baseSepolia } from "viem/chains";
import { NETWORKS, WALLET_ENV_RE, type NetworkId } from "./networks";

/**
 * Server-only viem clients, one set per network. Reads need only the network;
 * writes also need a wallet: the name of an environment variable holding a
 * private key (PRIVATE_KEY or WALLET_*). Keys never leave this module.
 *
 * RPC_URL_DEMO / RPC_URL_MAINNET override the public Base endpoints, which
 * rate-limit; set a provider URL (Alchemy, QuickNode…) before going live.
 */

const CHAINS: Record<NetworkId, Chain> = { demo: baseSepolia, mainnet: base };
const DEFAULT_RPC: Record<NetworkId, string> = { demo: "https://sepolia.base.org", mainnet: "https://mainnet.base.org" };
const RPC_ENV: Record<NetworkId, string> = { demo: "RPC_URL_DEMO", mainnet: "RPC_URL_MAINNET" };

const rpc = (network: NetworkId) => http(process.env[RPC_ENV[network]] || DEFAULT_RPC[network]);

/** A missing or malformed wallet setting, worded for the operator console. */
export class WalletConfigError extends Error {
  readonly userFacing = true;
}

const publicClients = new Map<NetworkId, PublicClient<Transport, Chain>>();

export function publicClientFor(network: NetworkId): PublicClient<Transport, Chain> {
  let client = publicClients.get(network);
  if (!client) {
    client = createPublicClient({ chain: CHAINS[network], transport: rpc(network) }) as PublicClient<Transport, Chain>;
    publicClients.set(network, client);
  }
  return client;
}

export interface Signer {
  network: NetworkId;
  /** Environment variable that holds the key. */
  wallet: string;
}

export type SignerClients = {
  walletClient: WalletClient<Transport, Chain, Account>;
  publicClient: PublicClient<Transport, Chain>;
};

const walletClients = new Map<string, SignerClients["walletClient"]>();

export function clientsFor({ network, wallet }: Signer): SignerClients {
  if (!WALLET_ENV_RE.test(wallet)) throw new WalletConfigError(`"${wallet}" isn't a wallet variable (use PRIVATE_KEY or WALLET_…)`);
  const raw = process.env[wallet]?.trim();
  if (!raw) throw new WalletConfigError(`${wallet} isn't set on the server (${NETWORKS[network].label} wallet)`);
  const key = (raw.startsWith("0x") ? raw : `0x${raw}`) as `0x${string}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new WalletConfigError(`${wallet} isn't a valid private key`);

  // Cached by variable and a key fingerprint, so a rotated key takes effect without a stale client.
  const cacheKey = `${network}:${wallet}:${key.slice(-8)}`;
  let walletClient = walletClients.get(cacheKey);
  if (!walletClient) {
    walletClient = createWalletClient({ chain: CHAINS[network], transport: rpc(network), account: privateKeyToAccount(key) });
    walletClients.set(cacheKey, walletClient);
  }
  return { walletClient, publicClient: publicClientFor(network) };
}
