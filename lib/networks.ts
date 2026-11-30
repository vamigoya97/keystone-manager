import type { Operator, OperatorNetwork, TokenConfig } from "./keystones";

/**
 * The two networks a keystone contract can live on. Client-safe: no keys or RPC
 * secrets here, only public chain facts.
 *
 * - demo:    Base Sepolia (test ETH, nothing of value)
 * - mainnet: Base (real ETH)
 *
 * Each operator signs with its own wallet per network. Wallet keys live only in
 * the host's environment variables; the dashboard stores which variable to use.
 */
export type NetworkId = "demo" | "mainnet";

export const NETWORK_IDS: readonly NetworkId[] = ["demo", "mainnet"];

export interface NetworkInfo {
  id: NetworkId;
  /** What operators see: "Demo" / "Mainnet". */
  label: string;
  /** The chain's own name. */
  chainName: string;
  chainId: number;
  scan: string;
  scanName: string;
}

export const NETWORKS: Record<NetworkId, NetworkInfo> = {
  demo: {
    id: "demo",
    label: "Demo",
    chainName: "Base Sepolia",
    chainId: 84532,
    scan: "https://sepolia.basescan.org",
    scanName: "BaseScan (Sepolia)",
  },
  mainnet: {
    id: "mainnet",
    label: "Mainnet",
    chainName: "Base",
    chainId: 8453,
    scan: "https://basescan.org",
    scanName: "BaseScan",
  },
};

export const isNetworkId = (v: unknown): v is NetworkId => v === "demo" || v === "mainnet";

/**
 * The network keystones used before networks were per keystone: whatever
 * NEXT_PUBLIC_GATE_CHAIN_ID pointed at (Base Sepolia unless set to 8453).
 */
export const LEGACY_NETWORK: NetworkId =
  Number(process.env.NEXT_PUBLIC_GATE_CHAIN_ID || "84532") === NETWORKS.mainnet.chainId ? "mainnet" : "demo";

/** Wallet the app signed with before per-operator wallets. */
export const LEGACY_WALLET = "PRIVATE_KEY";

/** The network a keystone's contract is on (older keystones predate the field). */
export const tokenNetwork = (token: Pick<TokenConfig, "network">): NetworkId => token.network ?? LEGACY_NETWORK;

/**
 * Wallet variables an operator may point at: PRIVATE_KEY (the original wallet)
 * or WALLET_<NAME>. The prefix keeps the dashboard from aiming the signer at
 * any other server secret.
 */
export const WALLET_ENV_RE = /^(PRIVATE_KEY|WALLET_[A-Z0-9_]{1,60})$/;

/**
 * An operator's settings for every network, with defaults filled in. Operators
 * saved before networks existed keep signing on the legacy network with
 * PRIVATE_KEY; every other network starts off.
 */
export function operatorNetworks(op: Pick<Operator, "networks"> | undefined): Record<NetworkId, OperatorNetwork> {
  const saved = op?.networks;
  const out = {} as Record<NetworkId, OperatorNetwork>;
  for (const id of NETWORK_IDS) {
    out[id] = saved?.[id] ?? (saved ? { enabled: false } : id === LEGACY_NETWORK ? { enabled: true, wallet: LEGACY_WALLET } : { enabled: false });
  }
  return out;
}

/** Networks this operator may deploy new contracts to (enabled and with a wallet). */
export const deployableNetworks = (op: Pick<Operator, "networks"> | undefined): NetworkId[] => {
  const nets = operatorNetworks(op);
  return NETWORK_IDS.filter((id) => nets[id].enabled && !!nets[id].wallet);
};
