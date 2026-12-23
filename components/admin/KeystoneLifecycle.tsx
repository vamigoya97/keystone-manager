"use client";

import { useEffect, useState } from "react";
import { ArchiveIcon, ArchiveRestoreIcon, EllipsisIcon, Trash2Icon } from "lucide-react";
import type { Keystone } from "@/lib/keystones";
import { Button as UiButton } from "@/components/ui/button";
import { HelpLabel, Tip } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Button, Field, Notice, useAdminApi } from "./ui";

/**
 * Archive, restore and delete for the selected keystone. Archiving hides it from
 * members (its pages and claims) and is undone by Restore. Only an archived
 * keystone can be deleted; see DeleteKeystone.
 */
export function KeystoneActions({
  keystone,
  onChanged,
  onDelete,
}: {
  keystone: Keystone;
  onChanged: (keystone: Keystone) => void;
  onDelete: () => void;
}) {
  const api = useAdminApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setArchived(archived: boolean) {
    setBusy(true);
    setError(null);
    try {
      onChanged(await api<Keystone>(`/api/admin/keystones/${keystone.slug}`, { method: "PATCH", json: { archived } }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <UiButton variant="ghost" size="icon" aria-label="Keystone actions" disabled={busy}>
            <EllipsisIcon />
          </UiButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {keystone.archivedAt ? (
            <>
              <Tip side="right" text="Members can open and claim it again.">
              <DropdownMenuItem onSelect={() => setArchived(false)}>
                <ArchiveRestoreIcon />
                Restore
              </DropdownMenuItem>
              </Tip>
              <DropdownMenuSeparator />
              <Tip side="right" text="Removes the keystone, its member records and its vault files for good. You confirm first.">
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2Icon />
                Delete…
              </DropdownMenuItem>
              </Tip>
            </>
          ) : (
            <Tip side="right" text="Hides it from members: they can't open its pages or claim it. Holders keep their tokens, and you can restore it.">
            <DropdownMenuItem onSelect={() => setArchived(true)}>
              <ArchiveIcon />
              Archive
            </DropdownMenuItem>
            </Tip>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </>
  );
}

/** Shown above the tabs while a keystone is archived. */
export function ArchivedNotice({ keystone, onRestore, onDelete }: { keystone: Keystone; onRestore: () => void; onDelete: () => void }) {
  const when = keystone.archivedAt ? new Date(keystone.archivedAt).toLocaleDateString(undefined, { dateStyle: "medium" }) : "";
  return (
    <div className="mb-4">
      <Notice tone="warn">
        <span>
          Archived {when}. Members can&apos;t open its pages or claim it, and it&apos;s off their My Keystones. Holders keep their tokens.{" "}
          <button onClick={onRestore} className="font-medium underline underline-offset-4">Restore</button>
          {" · "}
          <button onClick={onDelete} className="font-medium underline underline-offset-4">Delete</button>
        </span>
      </Notice>
    </div>
  );
}

type RetireStatus = { onchain: false; done: true } | { onchain: true; total: number; owned: boolean; done: boolean };

/**
 * Delete an archived keystone. When its contract was deployed from the console,
 * first burn every keystone on chain and give up the contract (the operator
 * wallet pays gas for each burn), or choose to leave the contract as it is.
 * Typing the name confirms.
 */
export function DeleteKeystone({
  keystone,
  memberCount,
  onClose,
  onDeleted,
}: {
  keystone: Keystone;
  memberCount: number;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const api = useAdminApi();
  const [status, setStatus] = useState<RetireStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [burnFirst, setBurnFirst] = useState(true);
  const [typed, setTyped] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [txs, setTxs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/admin/keystones/${keystone.slug}`;

  useEffect(() => {
    api<RetireStatus>(`${base}/retire`).then(setStatus, (e) => setStatusError(e.message));
  }, [api, base]);

  const onchain = status?.onchain && !status.done ? status : null;
  const burning = !!onchain && burnFirst;

  async function run() {
    setRunning(true);
    setError(null);
    try {
      if (burning) {
        let burned = 0;
        const total = onchain!.total;
        setProgress(total ? `Burning 0 of ${total}…` : "Closing the contract…");
        // Each call burns a few and returns; the last one also gives up the contract.
        for (;;) {
          const r = await api<{ done: boolean; burned: number; remaining: number; txs: string[] }>(`${base}/retire`, { method: "POST" });
          burned += r.burned;
          setTxs((t) => [...t, ...r.txs]);
          if (r.done) break;
          setProgress(`Burning ${burned} of ${total}…`);
        }
      }
      setProgress("Deleting the keystone…");
      await api(`${base}${onchain && !burnFirst ? "?keepContract=1" : ""}`, { method: "DELETE" });
      onDeleted();
    } catch (e: any) {
      setError(e.message);
      setProgress(null);
      setRunning(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !running && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {keystone.name}?</DialogTitle>
          <DialogDescription>
            This removes the keystone, its {memberCount} member record{memberCount === 1 ? "" : "s"}, its links from items, and its private vault files. It can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>

        {statusError ? (
          <Notice tone="bad">Couldn&apos;t check the contract: {statusError}</Notice>
        ) : !status ? (
          <p className="text-sm text-muted-foreground">Checking the contract…</p>
        ) : onchain ? (
          <fieldset className="grid gap-2 text-sm" disabled={running}>
            <legend className="mb-1 font-medium">
              Contract: {onchain.total} keystone{onchain.total === 1 ? "" : "s"} on chain
            </legend>
            <label className="flex gap-2">
              <input type="radio" name="contract" checked={burnFirst} onChange={() => setBurnFirst(true)} className="mt-1" />
              <span>
                Burn them all and close the contract
                <span className="block text-xs text-muted-foreground">
                  One transaction per keystone, then one to give up ownership, paid by the operator wallet. Nobody can mint or change the contract again. Its code stays on chain; contracts can&apos;t be erased.
                </span>
              </span>
            </label>
            <label className="flex gap-2">
              <input type="radio" name="contract" checked={!burnFirst} onChange={() => setBurnFirst(false)} className="mt-1" />
              <span>
                Keep the contract
                <span className="block text-xs text-muted-foreground">Holders keep their tokens; the console just forgets the keystone.</span>
              </span>
            </label>
          </fieldset>
        ) : status.onchain ? (
          <p className="text-sm text-muted-foreground">The contract is already closed: no owner, nothing left to burn.</p>
        ) : keystone.token.address ? (
          <p className="text-sm text-muted-foreground">Its linked contract wasn&apos;t deployed from the console, so it&apos;s left as it is.</p>
        ) : null}

        <Field label="Type its name to confirm" hint={<span className="font-mono">{keystone.name}</span>}>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} disabled={running} autoComplete="off" />
        </Field>

        {progress && <p className="text-sm text-muted-foreground" role="status">{progress}</p>}
        {error && <Notice tone="bad">{error}{txs.length ? " Run it again to carry on where it stopped." : ""}</Notice>}
        {txs.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {txs.length} transaction{txs.length === 1 ? "" : "s"} sent ·{" "}
            <a href={txs[txs.length - 1]} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">latest</a>
          </p>
        )}

        <DialogFooter>
          <Button type="button" onClick={onClose} disabled={running}>Cancel</Button>
          <Button
            variant="danger"
            busy={running}
            disabled={!status || !!statusError || typed.trim() !== keystone.name.trim()}
            onClick={run}
          >
            {burning ? "Burn and delete" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
