"use client";

import { HelpLabel, Tip } from "@/components/ui/tooltip";
import { useEffect, useState } from "react";
import { ChevronDownIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import type { Operator } from "@/lib/keystones";
import { NETWORKS, NETWORK_IDS, WALLET_ENV_RE, operatorNetworks, type NetworkId } from "@/lib/networks";
import { Button as UiButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { Badge, Button, Notice, shortAddr, useAdminApi, useCopy } from "./ui";

/** One operator wallet as the overview reports it. */
export type WalletInfo =
  | {
      network: NetworkId;
      wallet: string;
      address: string;
      chain: string;
      balanceEth: string;
      costPerMintEth: string;
      mintsRemaining: number | null;
      explorerUrl: string;
    }
  | { network: NetworkId; wallet: string; error: string };

/** wallets[operatorId][network] */
export type OperatorWalletMap = Record<string, Partial<Record<NetworkId, WalletInfo>>>;

const LOW_RUNWAY = 50;

const isLow = (w: WalletInfo) => !("error" in w) && w.mintsRemaining !== null && w.mintsRemaining < LOW_RUNWAY;

/**
 * Top-bar button for the selected operator's wallets: each network's balance at a
 * glance, details in the popover, and the editor for which networks it may use.
 */
export function OperatorWalletsMenu({
  operator,
  wallets,
  onSaved,
}: {
  operator: Operator;
  wallets: Partial<Record<NetworkId, WalletInfo>> | undefined;
  onSaved: (op: Operator) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const nets = operatorNetworks(operator);
  const configured = NETWORK_IDS.filter((id) => nets[id].wallet);
  const list = configured.map((id) => wallets?.[id]).filter((w): w is WalletInfo => !!w);
  const failed = list.some((w) => "error" in w);
  const low = list.some(isLow);

  return (
    <>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <UiButton variant="outline" size="sm" aria-label="Wallets and balances" className={cn("rounded-full", failed && "text-destructive", !failed && low && "text-amber")}>
            <span aria-hidden className={cn("size-1.5 rounded-full", failed ? "bg-destructive" : low ? "bg-amber" : configured.length ? "bg-emerald" : "bg-muted-foreground")} />
            {configured.length === 0 ? (
              "No wallets"
            ) : (
              configured.map((id) => {
                const w = wallets?.[id];
                return (
                  <span key={id} className="flex items-center gap-1">
                    <span className={cn("text-muted-foreground", id === "mainnet" && "text-amber")}>{NETWORKS[id].label}</span>
                    <span className="font-mono tabular-nums">{!w ? "…" : "error" in w ? "—" : Number(w.balanceEth).toFixed(4)}</span>
                  </span>
                );
              })
            )}
            <ChevronDownIcon className="text-muted-foreground" />
          </UiButton>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[22rem]">
          <div className="grid gap-4">
            <div className="text-sm text-muted-foreground">
              <HelpLabel help="These wallets sign this operator's contracts and mints, and pay the gas. Keep some ETH in each.">
                <span>Wallets for <span className="text-foreground">{operator.name}</span></span>
              </HelpLabel>
            </div>
            {NETWORK_IDS.map((id) => (
              <WalletCard key={id} network={id} enabled={nets[id].enabled} variable={nets[id].wallet} info={wallets?.[id]} />
            ))}
            <Button
              onClick={() => {
                setMenuOpen(false);
                setEditing(true);
              }}
            >
              Networks &amp; wallets…
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {editing && <NetworksDialog operator={operator} onClose={() => setEditing(false)} onSaved={onSaved} />}
    </>
  );
}

function WalletCard({ network, enabled, variable, info }: { network: NetworkId; enabled: boolean; variable?: string; info?: WalletInfo }) {
  const { copy, copied } = useCopy();
  const net = NETWORKS[network];
  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium">{net.label}</span>
        <span className="text-muted-foreground">{net.chainName}</span>
        <span className="ml-auto">
          {!variable ? <Badge>Not set up</Badge> : enabled ? <Badge tone="good">Deploys on</Badge> : <Badge>Deploys off</Badge>}
        </span>
      </div>
      {!variable ? (
        <p className="text-xs text-muted-foreground">No wallet. Add one under Networks &amp; wallets.</p>
      ) : !info ? (
        <p className="text-xs text-muted-foreground">Checking {variable}…</p>
      ) : "error" in info ? (
        <Notice tone="bad">{info.error}</Notice>
      ) : (
        <>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-semibold tabular-nums">{Number(info.balanceEth).toFixed(4)}</span>
            <span className="text-sm text-muted-foreground">ETH</span>
            {isLow(info) && <Badge tone="warn">Low</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            <Tip text={`Estimated at the current gas price. The key comes from the server variable ${info.wallet}.`}><span className="cursor-help">About <span className={isLow(info) ? "text-amber" : "text-foreground"}>{info.mintsRemaining?.toLocaleString() ?? "—"} mints</span> left</span></Tip>
          </p>
          <div className="flex items-center gap-2">
            <Tip text={`Copy the address to fund it with ${net.chainName} ETH.`}>
            <UiButton variant="outline" size="sm" className="flex-1 font-mono" onClick={() => copy(info.address)}>
              <CopyIcon />
              {copied === info.address ? "Copied" : shortAddr(info.address)}
            </UiButton>
            </Tip>
            <UiButton variant="ghost" size="sm" asChild>
              <a href={info.explorerUrl} target="_blank" rel="noopener noreferrer">
                Explorer
                <ExternalLinkIcon />
              </a>
            </UiButton>
          </div>
        </>
      )}
    </div>
  );
}

type Draft = Record<NetworkId, { enabled: boolean; wallet: string }>;

/** Turn networks on or off for an operator and name the wallet variable for each. */
function NetworksDialog({ operator, onClose, onSaved }: { operator: Operator; onClose: () => void; onSaved: (op: Operator) => void }) {
  const api = useAdminApi();
  const [draft, setDraft] = useState<Draft>(() => {
    const nets = operatorNetworks(operator);
    return Object.fromEntries(NETWORK_IDS.map((id) => [id, { enabled: nets[id].enabled, wallet: nets[id].wallet ?? "" }])) as Draft;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [draft]);

  const suggestion = (id: NetworkId) => `WALLET_${operator.id.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_${id.toUpperCase()}`;
  const problem = (id: NetworkId): string | null => {
    const w = draft[id].wallet.trim().toUpperCase();
    if (w && !WALLET_ENV_RE.test(w)) return "Use PRIVATE_KEY or a name starting with WALLET_ (letters, digits, _)";
    if (draft[id].enabled && !w) return "Add a wallet variable to turn this on";
    return null;
  };
  const invalid = NETWORK_IDS.some((id) => problem(id));
  const turningOnMainnet = draft.mainnet.enabled && !operatorNetworks(operator).mainnet.enabled;

  async function save() {
    if (turningOnMainnet && !confirm(`Let ${operator.name} deploy keystone contracts to ${NETWORKS.mainnet.chainName} mainnet with real ETH?`)) return;
    setBusy(true);
    try {
      const networks = Object.fromEntries(
        NETWORK_IDS.map((id) => [id, { enabled: draft[id].enabled, wallet: draft[id].wallet.trim().toUpperCase() || null }])
      );
      const updated = await api<Operator>(`/api/admin/operators/${encodeURIComponent(operator.id)}`, { method: "PATCH", json: { networks } });
      onSaved(updated);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Networks &amp; wallets · {operator.name}</DialogTitle>
          <DialogDescription>
            Where {operator.name} can deploy, and the wallet that signs and pays gas on each network.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          {NETWORK_IDS.map((id) => {
            const net = NETWORKS[id];
            const err = problem(id);
            return (
              <div key={id} className={cn("grid gap-3 rounded-md border p-4", id === "mainnet" && draft[id].enabled && "border-amber/50")}>
                <label className="flex items-center gap-3">
                  <Switch
                    checked={draft[id].enabled}
                    onCheckedChange={(c) => setDraft((d) => ({ ...d, [id]: { ...d[id], enabled: c } }))}
                  />
                  <span className="grid gap-0.5">
                    <span className="text-sm font-medium">
                      <HelpLabel help="Turning a network off only stops new deploys there; keystones already on it keep minting with the same wallet.">
                        <span>Deploy on {net.label} <span className="font-normal text-muted-foreground">· {net.chainName}</span></span>
                      </HelpLabel>
                    </span>
                    <span className={cn("text-xs text-muted-foreground", id === "mainnet" && "text-amber")}>
                      {id === "mainnet" ? "Real ETH. Contracts are permanent." : "Test ETH, for trying keystones out."}
                    </span>
                  </span>
                </label>
                <div className="grid gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground"><HelpLabel help="The name of the server's environment variable that holds the wallet's key, never the key itself. On Vercel: Settings → Environment Variables, then redeploy.">Wallet variable</HelpLabel></span>
                  <Input
                    value={draft[id].wallet}
                    placeholder="WALLET_…"
                    spellCheck={false}
                    autoComplete="off"
                    className="font-mono uppercase"
                    onChange={(e) => setDraft((d) => ({ ...d, [id]: { ...d[id], wallet: e.target.value } }))}
                  />
                  {err ? (
                    <span className="text-xs text-rose">{err}</span>
                  ) : (
                    !draft[id].wallet && (
                      <button
                        type="button"
                        className="justify-self-start text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                        onClick={() => setDraft((d) => ({ ...d, [id]: { ...d[id], wallet: suggestion(id) } }))}
                      >
                        Use {suggestion(id)}
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">
            Each contract is owned by the wallet that deployed it, so keep that wallet&apos;s variable unchanged while its keystones are live.
          </p>
          {error && <Notice tone="bad">{error}</Notice>}
        </div>

        <DialogFooter>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={busy} disabled={invalid} onClick={save}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
