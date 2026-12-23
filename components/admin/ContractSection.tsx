"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import type { Keystone } from "@/lib/keystones";
import { passTokenJson, type PassContent, type PassMetadata } from "@/lib/passMetadata";
import { contractLinks } from "@/lib/links";
import { NETWORKS, tokenNetwork, type NetworkId } from "@/lib/networks";
import { MEDIA_MAX_BYTES, VIDEO_MAX_SECONDS } from "@/lib/theme";
import { useAuthedFetch } from "@/lib/useAccess";
import TokenCard from "@/components/nfc/TokenCard";
import type { Detail } from "./AdminApp";
import { uploadImages } from "./DropsTab";
import { Checkbox } from "@/components/ui/checkbox";
import { ExternalLinkIcon } from "lucide-react";
import { HelpLabel, Tip } from "@/components/ui/tooltip";
import { Badge, Button, Notice, Panel, shortAddr, useAdminApi, useCopy } from "./ui";

type Estimate = { gas: string; costEth: string; affordable: boolean; network?: NetworkId; from?: string; balanceEth?: string };
type TxResult = { hash: string; explorerUrl: string };

/** ipfs://<cid> → gateway URL for previews. */
function ipfsToHttp(uri: string): string {
  if (!uri.startsWith("ipfs://")) return uri;
  const gw = process.env.NEXT_PUBLIC_PINATA_GATEWAY || "ipfs.io";
  return `https://${gw}/ipfs/${uri.slice(7)}`;
}

/**
 * Keystone artwork with a live card preview. `preview` overlays unsaved
 * details (name, colors, dates) from the Details form.
 */
const ARTWORK_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm"];

/** Upload keystone artwork: an image, or a looping video plus its first frame as the still image. */
async function uploadArtwork(authedFetch: ReturnType<typeof useAuthedFetch>, slug: string, file: File): Promise<Keystone> {
  if (!ARTWORK_TYPES.includes(file.type)) throw new Error("Use PNG, JPG, WebP, GIF, AVIF, MP4 or WebM");
  if (!file.type.startsWith("video/")) return uploadImages(authedFetch, slug, [file], "token");
  if (file.size > MEDIA_MAX_BYTES) throw new Error(`Keep looping artwork under ${MEDIA_MAX_BYTES / 1024 / 1024} MB`);
  const { still, width, height, duration } = await firstFrame(file);
  if (duration > VIDEO_MAX_SECONDS + 0.5) throw new Error(`Keep looping artwork to ${VIDEO_MAX_SECONDS} seconds or less (this one is ${Math.round(duration)} s)`);
  return uploadImages(authedFetch, slug, [file, still], "token", [{ width, height, duration }, { width, height }]);
}

/** The video's first frame as a JPEG, plus its size and length. */
async function firstFrame(file: File): Promise<{ still: File; width: number; height: number; duration: number }> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await new Promise<void>((resolve, reject) => {
      v.onloadeddata = () => resolve();
      v.onerror = () => reject(new Error("This video can't be read in the browser; try an MP4 (H.264)"));
    });
    v.currentTime = Math.min(0.1, (v.duration || 0) / 2);
    await new Promise<void>((resolve) => (v.onseeked = () => resolve()));
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.92));
    if (!blob) throw new Error("Couldn't capture a still frame from this video");
    const still = new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-still.jpg`, { type: "image/jpeg" });
    return { still, width: v.videoWidth, height: v.videoHeight, duration: Number.isFinite(v.duration) ? v.duration : 0 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ArtworkPanel({
  keystone,
  preview,
  onChange,
}: {
  keystone: Keystone;
  preview: Keystone;
  onChange: (next?: Partial<Detail>) => void;
}) {
  const api = useAdminApi();
  const authedFetch = useAuthedFetch();
  const art = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel
      title="Keystone artwork"
      help={`An image, or a looping MP4/WebM up to ${VIDEO_MAX_SECONDS} s. Pinned publicly to IPFS; its content address (ipfs://…) is what gets committed on chain. A video is committed as animation_url, with its first frame as the image.`}
    >
      <TokenCard keystone={preview} />
      <input
        ref={art}
        type="file"
        accept={ARTWORK_TYPES.join(",")}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) run("art", async () => onChange({ keystone: await uploadArtwork(authedFetch, keystone.slug, f) }));
        }}
      />
      <div className="mt-3 flex gap-2">
        <Button className="flex-1" busy={busy === "art"} onClick={() => art.current?.click()}>
          {keystone.tokenImage ? "Replace artwork" : "Upload image or video"}
        </Button>
        {keystone.tokenImage && (
          <Button
            title="Remove your artwork and show the keystone's standard card instead."
            busy={busy === "placeholder"}
            onClick={() =>
              run("placeholder", async () =>
                onChange({
                  keystone: await api<Keystone>(`/api/admin/keystones/${keystone.slug}`, { method: "PATCH", json: { tokenImage: null } }),
                })
              )
            }
          >
            Use placeholder
          </Button>
        )}
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
    </Panel>
  );
}

/** Where to look the contract up: BaseScan (contract, token tracker, deployment, first keystone) and, on Base mainnet, OpenSea. */
function ContractLinks({ address, network, deployTx, minted }: { address: string; network: NetworkId; deployTx?: string; minted: number }) {
  const l = contractLinks(address, NETWORKS[network].chainId);
  const link = "inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-muted-foreground shadow-xs hover:bg-secondary hover:text-foreground hover:no-underline dark:bg-input/30";
  const scan: [string, string][] = [
    ["Contract", l.scanContract],
    ["Token tracker", l.scanToken],
    ...(deployTx ? ([["Deployment tx", l.scanTx(deployTx)]] as [string, string][]) : []),
    ...(minted > 0 ? ([["Keystone #1", l.scanNft(1)]] as [string, string][]) : []),
  ];
  const opensea: [string, string][] = l.opensea
    ? [["Collection", l.opensea.collection], ...(minted > 0 ? ([["Keystone #1", l.opensea.token(1)]] as [string, string][]) : [])]
    : [];
  const row = (name: string, links: [string, string][], help?: string) => (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-36 shrink-0 text-xs text-muted-foreground"><HelpLabel help={help}>{name}</HelpLabel></span>
      {links.map(([label, href]) => (
        <a key={label} href={href} target="_blank" rel="noopener noreferrer" className={link}>
          {label}
          <ExternalLinkIcon className="size-3" />
        </a>
      ))}
    </div>
  );
  return (
    <div className="mt-4 space-y-2 border-t pt-4 text-sm">
      {row(l.scanName, scan, "A public block explorer: look up the contract, its holders and every transaction.")}
      {l.opensea ? (
        <>
          {row("OpenSea", opensea, minted === 0 ? "OpenSea lists the collection once the first keystone is forged." : undefined)}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-36 shrink-0 text-xs text-muted-foreground">
            <HelpLabel help="OpenSea doesn't list testnets. The link appears here when keystones are deployed on Base mainnet.">OpenSea</HelpLabel>
          </span>
          <span className="text-xs text-muted-foreground">Mainnet only</span>
        </div>
      )}
    </div>
  );
}

/**
 * The keystone's on-chain contract. Before a deploy: create one from the saved
 * Details. After: its status, on-chain metadata (write / lock) and transfer
 * rule, plus the option to deploy a replacement.
 */
export default function ContractSection({
  detail,
  unsaved,
  onChange,
}: {
  detail: Detail;
  /** The Details form has unsaved edits; the contract only ever uses saved details. */
  unsaved: boolean;
  onChange: (next?: Partial<Detail>) => void;
}) {
  const { keystone, tokenStats } = detail;
  const { token } = keystone;
  const { copy, copied } = useCopy();
  const [lastTx, setLastTx] = useState<TxResult | null>(null);
  const onchain = tokenStats?.onchain ?? null;
  const done = (tx: TxResult) => {
    setLastTx(tx);
    onChange();
  };

  const createPass = (
    <CreatePass
      keystone={keystone}
      pass={detail.pass}
      unsaved={unsaved}
      replacing={!!token.address}
      networks={detail.deployNetworks ?? []}
      onDeployed={(exp, tx) => {
        setLastTx(tx);
        onChange({ keystone: exp });
      }}
    />
  );

  return (
    <div className="space-y-4">
      {lastTx && (
        <Notice>
          Transaction confirmed.{" "}
          <a href={lastTx.explorerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4">
            View on explorer
            <ExternalLinkIcon className="size-3" />
          </a>
        </Notice>
      )}
      {token.address && (
        <Panel
          title="Contract"
          help={
            "The keystone's contract on chain: every keystone members claim is minted from it." +
            (token.owner ? ` Owned by ${shortAddr(token.owner)}, the operator's ${NETWORKS[tokenNetwork(token)].label} wallet at deploy, which signs mints and changes.` : "")
          }
          action={
            <div className="flex gap-1.5">
              {onchain?.transferable === false && <Badge>Non-transferable</Badge>}
              {onchain && (onchain.frozen ? <Badge>Metadata locked</Badge> : <Badge tone="warn">Metadata editable</Badge>)}
              <NetworkBadge network={tokenNetwork(token)} />
              <Badge tone="good">Live</Badge>
            </div>
          }
        >
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <Stat label="Address" help="Where the contract lives on chain. Click to copy it.">
              <button onClick={() => copy(token.address!)} className="font-mono hover:text-foreground">
                {copied === token.address ? "Copied" : shortAddr(token.address)}
              </button>
            </Stat>
            <Stat label="Standard" help="The kind of token. ERC-721 means each keystone is one of a kind.">{token.standard === "erc721" ? "ERC-721" : "ERC-20"}</Stat>
            <Stat label="Symbol" help="The short ticker wallets show. Fixed when the contract is deployed.">${token.symbol}</Stat>
            <Stat label="Minted" help="Keystones on chain now.">{tokenStats?.totalSupply ?? "—"}</Stat>
          </dl>
          {onchain && onchain.transferable !== null && (
            <TransferControl slug={keystone.slug} transferable={onchain.transferable} locked={!!onchain.transferRuleFrozen} onDone={done} />
          )}
          {onchain && (
            <OnchainMetadata
              keystone={keystone}
              pass={detail.pass}
              onchainName={tokenStats?.name ?? null}
              onchain={onchain}
              unsaved={unsaved}
              onDone={done}
            />
          )}
          {!tokenStats && <p className="mt-4 text-sm text-muted-foreground">Couldn&apos;t reach the network to read the contract.</p>}
          <ContractLinks address={token.address} network={tokenNetwork(token)} deployTx={token.deployTx} minted={Number(tokenStats?.totalSupply ?? 0)} />
          {/* Replacing the contract is part of this contract's details, last and closed until asked for. */}
          {createPass}
        </Panel>
      )}
      {!token.address && createPass}
    </div>
  );
}

/** Form to deploy a KeystonePass with image + text committed on chain. */
function CreatePass({
  keystone,
  pass,
  unsaved,
  replacing,
  networks,
  onDeployed,
}: {
  keystone: Keystone;
  /** What the contract will commit, built server-side from the saved Details. */
  pass: Detail["pass"];
  unsaved: boolean;
  replacing: boolean;
  /** Networks the operator may deploy to. */
  networks: NetworkId[];
  onDeployed: (exp: Keystone, tx: TxResult) => void;
}) {
  const api = useAdminApi();
  const [open, setOpen] = useState(!replacing);
  // Text and artwork come from the saved Details; only the contract rules are chosen here.
  const [f, setF] = useState({ freeze: false, transferable: false });
  // Start on the keystone's current network when allowed, else demo first: mainnet is never preselected unless it's the only one.
  const current = keystone.token.address ? tokenNetwork(keystone.token) : null;
  const [network, setNetwork] = useState<NetworkId | null>(
    current && networks.includes(current) ? current : networks.includes("demo") ? "demo" : networks[0] ?? null
  );
  useEffect(() => {
    if (network && !networks.includes(network)) setNetwork(networks.includes("demo") ? "demo" : networks[0] ?? null);
  }, [networks, network]);
  const mainnet = network === "mainnet";
  const name = "error" in pass ? keystone.name : pass.name;
  const symbol = "error" in pass ? keystone.token.symbol : pass.symbol;
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const url = `/api/admin/keystones/${keystone.slug}/deploy`;

  // Re-estimate gas (debounced) whenever the on-chain payload changes.
  const payload = JSON.stringify(pass);
  useEffect(() => {
    if (!open || !network) return;
    setEstimating(true);
    const t = setTimeout(() => {
      api<{ estimate: Estimate }>(url, { method: "POST", json: { ...f, network, estimateOnly: true } })
        .then((d) => {
          setEstimate(d.estimate);
          setError(null);
        })
        .catch((e) => {
          setEstimate(null);
          setError(e.message);
        })
        .finally(() => setEstimating(false));
    }, 700);
    return () => clearTimeout(t);
  }, [open, f, network, payload, url, api]);

  async function deploy() {
    if (!network) return;
    const net = NETWORKS[network];
    const lines = [
      mainnet
        ? `Deploy "${name}" ($${symbol}) to ${net.chainName} MAINNET?\n\nThis spends real ETH and the contract is permanent.`
        : `Deploy "${name}" ($${symbol}) to ${net.label} (${net.chainName})?`,
      estimate ? `Estimated cost: ~${Number(estimate.costEth).toFixed(6)} ETH from the operator's ${net.label} wallet${estimate.from ? ` (${shortAddr(estimate.from)})` : ""}.` : "",
      f.freeze ? "Metadata will be LOCKED forever and can never be edited." : "",
      f.transferable
        ? "Keystones will be TRANSFERABLE: holders can sell, gift or move them."
        : "Keystones will be NON-TRANSFERABLE: they stay in the wallet they're minted to.",
      replacing ? "This replaces the current contract — holders of the old token lose access." : "",
    ].filter(Boolean);
    if (!confirm(lines.join("\n\n"))) return;
    if (mainnet && prompt(`Type MAINNET to deploy "${name}" to ${net.chainName} with real ETH.`)?.trim() !== "MAINNET") return;

    setDeploying(true);
    setError(null);
    try {
      const d = await api<{ keystone: Keystone } & TxResult>(url, { method: "POST", json: { ...f, network, confirmMainnet: mainnet } });
      onDeployed(d.keystone, { hash: d.hash, explorerUrl: d.explorerUrl });
      setOpen(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setDeploying(false);
    }
  }

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const about =
    "Deploys a KeystonePass (ERC-721) owned by the operator's wallet on the network you pick: members claim for free and only the operator can mint. The saved details and artwork are stored in the contract itself, so wallets and marketplaces read the keystone straight from the chain. To change the text, edit Details above.";
  const action = !open && <Button onClick={() => setOpen(true)}>{replacing ? "New contract" : "Create"}</Button>;
  // A replacement sits inside the Contract card, under its details; a first contract gets its own card.
  const frame = (children: React.ReactNode) =>
    replacing ? (
      <section aria-labelledby="new-contract-heading" className="mt-4 border-t pt-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 id="new-contract-heading" className="text-sm font-medium"><HelpLabel help={about}>Deploy a new keystone contract</HelpLabel></h3>
          {action}
        </div>
        {children}
      </section>
    ) : (
      <Panel title="Create keystone contract" help={about} action={action}>
        {children}
      </Panel>
    );

  return frame(
    <>
      {open && (
        <div className="space-y-4">
          {"error" in pass ? (
            <Notice tone="bad">{pass.error}</Notice>
          ) : (
            <TokenUriPreview title={`tokenURI(1) · $${symbol}`} json={passTokenJson(pass, 1)} />
          )}
          {unsaved && <Notice tone="warn">Details has unsaved changes. Save them first; the contract uses the saved details.</Notice>}

          {networks.length === 0 ? (
            <Notice tone="warn">This operator has no network turned on. Add a wallet under Networks &amp; wallets, above the keystone list.</Notice>
          ) : (
            <div className="grid gap-2">
              <span className="text-sm font-medium"><HelpLabel help="Where the contract is deployed. Demo is a free test network; Mainnet is permanent and uses real ETH.">Network</HelpLabel></span>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Network">
                {networks.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={network === id}
                    onClick={() => setNetwork(id)}
                    className={
                      "rounded-md border px-3 py-1.5 text-sm transition-colors " +
                      (network === id
                        ? id === "mainnet"
                          ? "border-amber bg-amber/10 text-foreground"
                          : "border-foreground bg-secondary text-foreground"
                        : "text-muted-foreground hover:bg-secondary")
                    }
                  >
                    {NETWORKS[id].label} <span className="text-muted-foreground">· {NETWORKS[id].chainName}</span>
                  </button>
                ))}
              </div>
              {mainnet && (
                <Notice tone="warn">Mainnet uses real ETH and the contract can&apos;t be deleted. Try it on Demo first.</Notice>
              )}
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <Checkbox className="mt-0.5" checked={!f.transferable} onCheckedChange={(c) => set("transferable", c !== true)} />
            <span className="leading-none font-medium">
              <HelpLabel help="On by default: keystones stay in the wallet they're minted to, with no selling, gifting or moving. Enforced by the contract. Untick to allow transfers; you can change this later unless you lock it.">Non-transferable keystones</HelpLabel>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <Checkbox className="mt-0.5" checked={f.freeze} onCheckedChange={(c) => set("freeze", c === true)} />
            <span className="leading-none font-medium">
              <HelpLabel help="Name, artwork and text can never be changed. Leave off to edit later (you can still lock it any time).">Lock metadata at deploy</HelpLabel>
            </span>
          </label>

          {error && <Notice tone="bad">{error}</Notice>}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <span className="text-sm text-muted-foreground">
              {estimating ? (
                "Estimating cost…"
              ) : estimate ? (
                <>
                  ≈ <span className="text-foreground">{Number(estimate.costEth).toFixed(6)} ETH</span> paid by the
                  operator&apos;s {network ? NETWORKS[network].label : ""} wallet ({Number(estimate.gas).toLocaleString()} gas)
                  {!estimate.affordable && <span className="text-amber"> · wallet balance too low</span>}
                </>
              ) : null}
            </span>
            <div className="flex gap-2">
              {replacing && <Button onClick={() => setOpen(false)}>Cancel</Button>}
              <Button
                variant="primary"
                busy={deploying}
                disabled={unsaved || "error" in pass || !network || estimate?.affordable === false}
                onClick={deploy}
              >
                {deploying ? "Deploying…" : network ? `Deploy to ${NETWORKS[network].label}` : "Deploy contract"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** The tokenURI JSON a holder's wallet or marketplace reads, with the artwork beside it. */
function TokenUriPreview({ title, json }: { title: string; json: Record<string, unknown> }) {
  const image = typeof json.image === "string" ? json.image : "";
  return (
    <div className="overflow-hidden rounded-xl border border-input bg-background">
      <div className="flex items-center gap-3 border-b px-3 py-2">
        {image ? (
          <img src={ipfsToHttp(image)} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
        ) : (
          <div className="h-8 w-8 shrink-0 rounded-md bg-secondary" />
        )}
        <span className="font-mono text-xs text-muted-foreground">{title}</span>
        {!image && <span className="ml-auto text-xs text-amber">No artwork yet</span>}
      </div>
      <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap px-3 py-2.5 font-mono text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
        {JSON.stringify(json, null, 2)}
      </pre>
    </div>
  );
}

const FIELD_LABELS: Record<keyof PassMetadata, string> = {
  description: "description",
  image: "artwork",
  inscription: "inscription",
  externalUrl: "external link",
  animationUrl: "animation",
  backgroundColor: "background color",
  attributes: "attributes",
};

/**
 * What the contract has committed on chain. While unlocked, writes the
 * metadata built from the saved Details when it differs from the chain.
 */
function OnchainMetadata({
  keystone,
  pass,
  onchainName,
  onchain,
  unsaved,
  onDone,
}: {
  keystone: Keystone;
  pass: Detail["pass"];
  onchainName: string | null;
  onchain: PassMetadata & { frozen: boolean; transferable: boolean | null };
  unsaved: boolean;
  onDone: (tx: TxResult) => void;
}) {
  const api = useAdminApi();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/admin/keystones/${keystone.slug}/metadata`;

  const changed =
    "error" in pass
      ? []
      : (Object.keys(FIELD_LABELS) as (keyof PassMetadata)[])
          // An empty new image keeps the one on chain.
          .filter((k) => !(k === "image" && !pass.metadata.image) && pass.metadata[k] !== onchain[k])
          .map((k) => FIELD_LABELS[k]);
  const nameDiffers = !!onchainName && onchainName !== keystone.name;
  const committed: PassContent = { name: onchainName ?? keystone.name, symbol: keystone.token.symbol, metadata: onchain };

  async function send(action: "update" | "freeze") {
    if (action === "freeze" && !confirm("Lock the on-chain metadata forever? This can't be undone.")) return;
    setBusy(action);
    setError(null);
    try {
      onDone(await api<TxResult>(url, { method: "POST", json: { action } }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-5 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground"><HelpLabel help="What wallets and marketplaces read from the contract now. Saving Details doesn't change it until you write them to the chain.">Committed on chain</HelpLabel></span>
        {!onchain.frozen && (
          <Button className="h-8" title="Name, artwork and text on chain can never be changed again. This can't be undone." busy={busy === "freeze"} onClick={() => send("freeze")}>
            Lock forever
          </Button>
        )}
      </div>
      <TokenUriPreview title="tokenURI(1)" json={passTokenJson(committed, 1)} />
      {"error" in pass && <Notice tone="bad">{pass.error}</Notice>}
      {!onchain.frozen && changed.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ring bg-secondary px-3 py-2.5">
          <span className="text-sm text-muted-foreground">
            Details differ from the chain: <span className="text-foreground">{changed.join(", ")}</span>.
            {unsaved && " Save Details first."}
          </span>
          <Button className="h-8" variant="primary" title="Sends the saved Details to the contract. The operator's wallet pays gas." busy={busy === "update"} disabled={unsaved} onClick={() => send("update")}>
            Write details to chain
          </Button>
        </div>
      )}
      {onchain.frozen && changed.length > 0 && (
        <p className="text-sm text-muted-foreground">Metadata is locked, so Details changes ({changed.join(", ")}) stay off chain.</p>
      )}
      {nameDiffers && (
        <p className="text-sm text-muted-foreground">
          The contract name stays &ldquo;{onchainName}&rdquo;: names and symbols are fixed at deploy. The new name shows everywhere in the app.
        </p>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

/** Allow/block wallet-to-wallet transfers on the keystone contract, or lock the rule. */
function TransferControl({
  slug,
  transferable,
  locked,
  onDone,
}: {
  slug: string;
  transferable: boolean;
  locked: boolean;
  onDone: (tx: TxResult) => void;
}) {
  const api = useAdminApi();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/admin/keystones/${slug}/transfers`;

  async function send(json: object, confirmText: string, label: string) {
    if (!confirm(confirmText)) return;
    setBusy(label);
    setError(null);
    try {
      onDone(await api<TxResult>(url, { method: "POST", json }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-5 rounded-xl border bg-background px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              <HelpLabel
                help={
                  transferable
                    ? "Holders can sell, gift or move their keystone to another wallet."
                    : "Keystones stay in the wallet they were minted to. You can still revoke by burning."
                }
              >
                Transfers
              </HelpLabel>
            </span>
            {transferable ? <Badge tone="good">Allowed</Badge> : <Badge>Blocked</Badge>}
            {locked && <Badge>Locked forever</Badge>}
          </div>
        </div>
        {!locked && (
          <div className="flex gap-2">
            <Button
              className="h-8"
              title={transferable ? "Keystones stay in the wallet they're in. Applies to every existing and future one." : "Let holders sell, gift or move their keystones."}
              busy={busy === "set"}
              onClick={() =>
                send(
                  { action: "set", transferable: !transferable },
                  transferable
                    ? "Block transfers? Every existing and future keystone becomes non-transferable."
                    : "Allow transfers? Holders will be able to sell or move their keystones.",
                  "set"
                )
              }
            >
              {transferable ? "Make non-transferable" : "Allow transfers"}
            </Button>
            <Button
              className="h-8"
              title="Keep the transfer rule as it is for good. This can't be undone."
              busy={busy === "freeze"}
              onClick={() =>
                send(
                  { action: "freeze" },
                  `Lock this rule forever? Transfers will be permanently ${transferable ? "allowed" : "blocked"}.`,
                  "freeze"
                )
              }
            >
              Lock rule
            </Button>
          </div>
        )}
      </div>
      {error && <div className="mt-3"><Notice tone="bad">{error}</Notice></div>}
    </div>
  );
}

function Stat({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground"><HelpLabel help={help}>{label}</HelpLabel></dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

/** Which network a contract is on; mainnet stands out. */
export function NetworkBadge({ network }: { network: NetworkId }) {
  return <Badge tone={network === "mainnet" ? "warn" : undefined}>{NETWORKS[network].label}</Badge>;
}
