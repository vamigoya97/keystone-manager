import {
  encodeDeployData,
  erc20Abi,
  erc721Abi,
  formatEther,
  parseAbi,
  type Address,
} from "viem";
import type { TokenConfig } from "./keystones";
import passArtifact from "./keystone-pass.json";
import type { PassMetadata } from "./passMetadata";
import { NETWORKS, tokenNetwork, type NetworkId } from "./networks";
import type { Signer } from "./wallet-client";

export type { Signer } from "./wallet-client";

/**
 * Server-only chain helpers. Every write is signed and paid for by an operator
 * wallet (see lib/signer) so holders never need ETH. Reads use the network the
 * keystone's contract is on.
 */

// Lazy so routes that never touch the chain (no contract yet) don't load viem clients.
const wc = () => import("./wallet-client");
const clients = async (signer: Signer) => (await wc()).clientsFor(signer);
const reader = async (network: NetworkId) => (await wc()).publicClientFor(network);
const scan = (network: NetworkId) => NETWORKS[network].scan;

const MINT_ABI = {
  erc20: parseAbi(["function mint(address to, uint256 quantity) payable"]),
  erc721: parseAbi(["function mint(address to)"]),
};

/** Rough gas for one operator-paid mint — used for the runway estimate. */
const MINT_GAS = BigInt(120_000);

/**
 * Does any of the wallets hold at least `minBalance` of the token?
 * By default a failed read counts as zero; with `strict`, network errors
 * are thrown so callers can tell "holds nothing" from "couldn't check".
 */
/** The first of these wallets that holds the keystone, if any. */
export async function holdingWallet(token: TokenConfig, wallets: string[]): Promise<string | undefined> {
  for (const w of wallets) if (await holdsToken(token, [w])) return w.toLowerCase();
  return undefined;
}

export async function holdsToken(
  token: TokenConfig,
  wallets: string[],
  { strict = false } = {}
): Promise<boolean> {
  if (!token.address || wallets.length === 0) return false;
  const publicClient = await reader(tokenNetwork(token));
  const min = BigInt(token.minBalance);
  const balances = await Promise.all(
    wallets.map((w) => {
      const read = publicClient.readContract({
        address: token.address!,
        abi: token.standard === "erc20" ? erc20Abi : erc721Abi,
        functionName: "balanceOf",
        args: [w as Address],
      });
      return strict ? read : read.catch(() => BigInt(0));
    })
  );
  return balances.some((b) => b >= min);
}

export async function mintTo(signer: Signer, token: TokenConfig, to: Address) {
  const { walletClient, publicClient } = await clients(signer);
  const hash =
    token.standard === "erc20"
      ? await walletClient.writeContract({
          address: token.address!,
          abi: MINT_ABI.erc20,
          functionName: "mint",
          args: [to, BigInt(token.minBalance)],
        })
      : await walletClient.writeContract({
          address: token.address!,
          abi: MINT_ABI.erc721,
          functionName: "mint",
          args: [to],
        });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Mint reverted on chain");
  return { hash, explorerUrl: `${scan(signer.network)}/tx/${hash}` };
}

export interface PassDeploy {
  name: string;
  symbol: string;
  metadata: PassMetadata;
  /** Lock the metadata permanently at deploy time. */
  freeze: boolean;
  /** false = soulbound: passes can't move between wallets. */
  transferable: boolean;
}

const passAbi = passArtifact.abi;
const passBytecode = passArtifact.bytecode as `0x${string}`;

async function passDeployData(signer: Signer, p: PassDeploy) {
  const { walletClient } = await clients(signer);
  return encodeDeployData({
    abi: passAbi,
    bytecode: passBytecode,
    args: [p.name, p.symbol, p.metadata, p.freeze, p.transferable, walletClient.account.address],
  });
}

/** Gas + ETH the operator wallet would pay to deploy this pass. */
export async function estimatePassDeploy(signer: Signer, p: PassDeploy) {
  const { walletClient, publicClient } = await clients(signer);
  const [gas, gasPrice, balance] = await Promise.all([
    publicClient.estimateGas({ account: walletClient.account, data: await passDeployData(signer, p) }),
    publicClient.getGasPrice(),
    publicClient.getBalance({ address: walletClient.account.address }),
  ]);
  const cost = gas * gasPrice;
  return {
    gas: gas.toString(),
    costEth: formatEther(cost),
    affordable: balance >= cost,
    network: signer.network,
    from: walletClient.account.address,
    balanceEth: formatEther(balance),
  };
}

/** Deploy a KeystonePass, owned by the signing wallet, with on-chain metadata. */
export async function deployKeystonePass(signer: Signer, p: PassDeploy) {
  const { walletClient, publicClient } = await clients(signer);
  const hash = await walletClient.sendTransaction({ data: await passDeployData(signer, p) });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    throw new Error("Deployment failed");
  }
  return {
    address: receipt.contractAddress,
    owner: walletClient.account.address,
    hash,
    explorerUrl: `${scan(signer.network)}/tx/${hash}`,
  };
}

/** Rewrite a pass's on-chain metadata (reverts once frozen). */
export async function setPassMetadata(signer: Signer, address: Address, m: PassMetadata) {
  const { walletClient, publicClient } = await clients(signer);
  const hash = await walletClient.writeContract({
    address,
    abi: passAbi,
    functionName: "setMetadata",
    args: [m],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Metadata update reverted");
  return { hash, explorerUrl: `${scan(signer.network)}/tx/${hash}` };
}

/** Permanently lock a pass's metadata. */
export async function freezePassMetadata(signer: Signer, address: Address) {
  return passWrite(signer, address, "freezeMetadata", []);
}

/** Allow (true) or block (false, soulbound) wallet-to-wallet transfers. */
export async function setPassTransferable(signer: Signer, address: Address, transferable: boolean) {
  return passWrite(signer, address, "setTransferable", [transferable]);
}

/** Permanently fix the current transfer rule. */
export async function freezePassTransferRule(signer: Signer, address: Address) {
  return passWrite(signer, address, "freezeTransferRule", []);
}

async function passWrite(signer: Signer, address: Address, functionName: string, args: unknown[]) {
  const { walletClient, publicClient } = await clients(signer);
  const hash = await walletClient.writeContract({ address, abi: passAbi, functionName, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${functionName} reverted`);
  return { hash, explorerUrl: `${scan(signer.network)}/tx/${hash}` };
}

/**
 * Read what a KeystonePass has committed on chain. Returns null for
 * contracts that aren't KeystonePass (e.g. a linked ERC-20).
 */
export async function readPassMetadata(network: NetworkId, address: Address) {
  const publicClient = await reader(network);
  const read = (functionName: string) => publicClient.readContract({ address, abi: passAbi, functionName });
  try {
    const [m, frozen] = await Promise.all([read("metadata"), read("metadataFrozen")]);
    const [description, image, inscription, externalUrl, animationUrl, backgroundColor, attributes] = m as string[];
    const transfer = await Promise.all([read("transferable"), read("transferRuleFrozen")]).catch(() => null);
    return {
      description,
      image,
      inscription,
      externalUrl,
      animationUrl,
      backgroundColor,
      attributes,
      frozen: frozen as boolean,
      /** null when the contract predates the transfer lock. */
      transferable: transfer ? (transfer[0] as boolean) : null,
      transferRuleFrozen: transfer ? (transfer[1] as boolean) : null,
    };
  } catch {
    return null;
  }
}

/** Address, balance and mint runway of one operator wallet. */
export async function walletInfo(signer: Signer) {
  const { walletClient, publicClient } = await clients(signer);
  const address = walletClient.account.address;
  const [balance, gasPrice] = await Promise.all([
    publicClient.getBalance({ address }),
    publicClient.getGasPrice(),
  ]);
  const perMint = gasPrice * MINT_GAS;
  return {
    address,
    network: signer.network,
    wallet: signer.wallet,
    chain: NETWORKS[signer.network].chainName,
    balanceEth: formatEther(balance),
    costPerMintEth: formatEther(perMint),
    mintsRemaining: perMint > BigInt(0) ? Number(balance / perMint) : null,
    explorerUrl: `${scan(signer.network)}/address/${address}`,
  };
}

/** The address a wallet variable signs as, without touching the network. */
export async function walletAddress(signer: Signer): Promise<Address> {
  return (await clients(signer)).walletClient.account.address;
}

export async function tokenStats(token: TokenConfig) {
  if (!token.address) return null;
  const network = tokenNetwork(token);
  const publicClient = await reader(network);
  const read = (functionName: "name" | "totalSupply") =>
    publicClient
      .readContract({
        address: token.address!,
        abi: parseAbi(["function name() view returns (string)", "function totalSupply() view returns (uint256)"]),
        functionName,
      })
      .catch(() => null);
  const [name, totalSupply, onchain] = await Promise.all([
    read("name"),
    read("totalSupply"),
    token.standard === "erc721" ? readPassMetadata(network, token.address) : Promise.resolve(null),
  ]);
  return {
    name: name as string | null,
    totalSupply: totalSupply === null ? null : String(totalSupply),
    network,
    explorerUrl: `${scan(network)}/address/${token.address}`,
    /** On-chain metadata when the contract is a KeystonePass. */
    onchain,
  };
}


// ── Retiring a pass (deleting its keystone) ─────────────────────

/**
 * The live token ids of a KeystonePass (ids start at 1; burned ones are skipped),
 * plus who owns the contract. Reads ids in multicall pages until totalSupply are found.
 */
export async function passHoldings(network: NetworkId, address: Address) {
  const publicClient = await reader(network);
  const read = (functionName: "totalSupply" | "owner") => publicClient.readContract({ address, abi: passAbi, functionName });
  const [supply, owner] = await Promise.all([read("totalSupply"), read("owner")]);
  const total = Number(supply as bigint);
  const ids: bigint[] = [];
  const PAGE = 200;
  // Burned tokens leave gaps, so keep paging until every live one is found (capped).
  for (let start = 1; ids.length < total && start < 20_000; start += PAGE) {
    const page = Array.from({ length: PAGE }, (_, i) => BigInt(start + i));
    const owners = await publicClient.multicall({
      contracts: page.map((id) => ({ address, abi: erc721Abi, functionName: "ownerOf" as const, args: [id] as const })),
      allowFailure: true,
    });
    ids.push(...page.filter((_, i) => owners[i].status === "success"));
  }
  return { ids, total, owner: owner as Address };
}

/** Operator burn of one keystone (the contract owner may burn any token). */
export async function burnPass(signer: Signer, address: Address, tokenId: bigint) {
  return passWrite(signer, address, "burn", [tokenId]);
}

/** Give up ownership for good: nobody can mint, burn or change the contract again. */
export async function renouncePass(signer: Signer, address: Address) {
  return passWrite(signer, address, "renounceOwnership", []);
}

/** The KeystonePass token ids `holder` owns now (usually one), found by paging ownerOf. */
export async function passTokensOf(network: NetworkId, address: Address, holder: Address) {
  const publicClient = await reader(network);
  const [balance, supply] = await Promise.all([
    publicClient.readContract({ address, abi: erc721Abi, functionName: "balanceOf", args: [holder] }),
    publicClient.readContract({ address, abi: passAbi, functionName: "totalSupply" }),
  ]);
  const want = Number(balance);
  const ids: bigint[] = [];
  const PAGE = 200;
  let live = 0;
  const total = Number(supply as bigint);
  for (let start = 1; ids.length < want && live < total && start < 20_000; start += PAGE) {
    const page = Array.from({ length: PAGE }, (_, i) => BigInt(start + i));
    const owners = await publicClient.multicall({
      contracts: page.map((id) => ({ address, abi: erc721Abi, functionName: "ownerOf" as const, args: [id] as const })),
      allowFailure: true,
    });
    owners.forEach((o, i) => {
      if (o.status !== "success") return;
      live++;
      if ((o.result as string).toLowerCase() === holder.toLowerCase()) ids.push(page[i]);
    });
  }
  return ids;
}
