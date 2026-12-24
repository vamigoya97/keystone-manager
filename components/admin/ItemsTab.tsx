"use client";

import { useEffect, useMemo, useState } from "react";
import type { MemberContact } from "@/lib/auth";
import { chipLinked, type ChipRun, type ChipSecurity, type ItemBatch, type Keystone, type Member, type Operator } from "@/lib/keystones";
import type { Detail } from "./AdminApp";
import ItemsPanel from "./ItemsPanel";
import { cn } from "@/lib/utils";
import { Badge, Button, Field, Notice, Panel, shortAddr, useAdminApi, useCopy } from "./ui";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { HelpLabel, Tip } from "@/components/ui/tooltip";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, CheckIcon, ExternalLinkIcon, LinkIcon, LockIcon, PlusIcon, Trash2Icon } from "lucide-react";

/**
 * Chips: the chip type (with NTAG 424 programming for secure chips), one table of
 * every item from new link to aligned member (links stay listed, new batches add to them), and the operator's item batches that unlock this keystone together with others.
 */
export default function ItemsTab({
  detail,
  operator,
  keystones,
  batches,
  onChange,
  onItemsChange,
}: {
  detail: Detail;
  operator: Operator;
  /** All of the operator's keystones, for batches that unlock several. */
  keystones: Keystone[];
  /** The operator's item batches. */
  batches: ItemBatch[];
  onChange: (next?: Partial<Detail>) => void;
  onItemsChange: () => void;
}) {
  const { keystone } = detail;
  const secure = (keystone.chipSecurity ?? "static") === "ntag424";
  return (
    <div className="space-y-4">
      <ChipSecurityPanel keystone={keystone} onChange={onChange} />
      {secure && <Ntag424Sheet slug={keystone.slug} />}
      <ItemsLedger detail={detail} onChange={onChange} secure={secure} />
      <ItemsPanel
        operator={operator}
        keystone={keystone}
        tokens={keystones}
        batches={batches.filter((b) => b.tokens.includes(keystone.slug))}
        onChange={onItemsChange}
      />
    </div>
  );
}

type Link = { chipId: string; url: string; createdAt: string; setAt?: string };
type Status = "new" | "set" | "aligned" | "revoked";
/** An item: a link nobody has claimed yet, a member, or both once aligned. */
type Row = { key: string; chipId: string | null; status: Status; link?: Link; member?: Member };
type SortKey = "item" | "status" | "contact" | "wallet" | "aligned";

const STATUS: Record<Status, { label: string; rank: number; help: string }> = {
  new: { label: "New", rank: 0, help: "Link made, not written onto a keystone yet." },
  set: { label: "Set", rank: 1, help: "On a keystone, waiting for its first tap." },
  aligned: { label: "Aligned", rank: 2, help: "Tapped and claimed by a member." },
  revoked: { label: "Revoked", rank: 3, help: "The member's vault access was ended." },
};

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Rows missing the sorted value go last whichever way the column is sorted; null when both have one. */
const last = (x: unknown, y: unknown) => (x == null ? (y == null ? 0 : 1) : y == null ? -1 : null);

function useSort<K extends string>(key: K, newestFirst: K[]) {
  const [sort, setSort] = useState<{ key: K; dir: 1 | -1 }>({ key, dir: 1 });
  const toggle = (k: K) => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : newestFirst.includes(k) ? -1 : 1 }));
  return { ...sort, toggle };
}

function SortHead<K extends string>({ by, sort, help, children }: { by: K; help?: string; sort: { key: K; dir: 1 | -1; toggle: (k: K) => void }; children: React.ReactNode }) {
  const on = sort.key === by;
  return (
    <TableHead aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => sort.toggle(by)} className={cn("inline-flex items-center gap-1 hover:text-foreground", on && "text-foreground")}>
        <Tip text={help}><span>{children}</span></Tip>
        {on ? sort.dir === 1 ? <ArrowUpIcon className="size-3" /> : <ArrowDownIcon className="size-3" /> : <ArrowUpDownIcon className="size-3 opacity-40" />}
      </button>
    </TableHead>
  );
}

function saveCsv(name: string, rows: string[][]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }));
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Every item in one table, what's left to do first: New (link made, not written yet), Set (marked by
 * the operator as written onto its keystone), Aligned (tapped and claimed) and Revoked. Marking is by
 * hand, since the app can't see a link being written; aligning changes the status by itself. Secure
 * (NTAG 424) chips only become known when tapped, so they have no New or Set items.
 */
function ItemsLedger({ detail, onChange, secure }: { detail: Detail; onChange: (next?: Partial<Detail>) => void; secure: boolean }) {
  const { keystone, members } = detail;
  const slug = keystone.slug;
  const api = useAdminApi();
  const { copy, copied } = useCopy();
  const [links, setLinks] = useState<Link[]>([]);
  const [runs, setRuns] = useState<ChipRun[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Status | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const sort = useSort<SortKey>("status", ["aligned"]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** Revoked members whose burn failed this session: their row offers Retry burn. */
  const [unburned, setUnburned] = useState<Set<string>>(new Set());
  /** Revoking burns the keystone when the contract was deployed from the console (its owner is the operator wallet). */
  const burns = !!keystone.token.address && keystone.token.standard === "erc721" && !!keystone.token.deployTx;
  const explorer = detail.tokenStats?.explorerUrl.replace(/\/address\/.*$/, "");

  useEffect(() => {
    if (secure) return setLoaded(true);
    let cancelled = false;
    api<{ links: Link[]; runs: ChipRun[] }>(`/api/admin/keystones/${slug}/chips`)
      .then((d) => {
        if (cancelled) return;
        setLinks(d.links);
        setRuns(d.runs);
        // No links yet: open the form so the first batch is one step away.
        if (d.links.length === 0) setAdding(true);
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [api, slug, secure]);

  // Contacts (phone or email) come from Privy, apart from the rest: the table shows at once and they fill in.
  const [contacts, setContacts] = useState<Record<string, MemberContact> | null>(null);
  const [contactsFailed, setContactsFailed] = useState(false);
  const wallets = members.map((m) => m.address).sort().join();
  useEffect(() => {
    if (!wallets) return setContacts({});
    let cancelled = false;
    api<{ contacts: Record<string, MemberContact>; failed: number }>(`/api/admin/keystones/${slug}/members`)
      .then((d) => {
        if (cancelled) return;
        setContacts(d.contacts);
        setContactsFailed(d.failed > 0);
      })
      .catch(() => {
        if (cancelled) return;
        setContacts((p) => p ?? {});
        setContactsFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [api, slug, wallets]);

  const q = query.trim().toLowerCase();
  const items = useMemo<Row[]>(() => {
    const linkOf = new Map(links.map((l) => [l.chipId, l]));
    const taken = new Set(members.map((m) => m.chipId));
    return [
      ...links.filter((l) => !taken.has(l.chipId)).map<Row>((l) => ({ key: l.chipId, chipId: l.chipId, status: l.setAt ? "set" : "new", link: l })),
      // Members may have no saved link: secure chips, links made before links were saved, or no chip linked.
      ...members.map<Row>((m) => ({
        key: m.address,
        chipId: chipLinked(m.chipId) ? m.chipId : null,
        status: m.revoked ? "revoked" : "aligned",
        link: linkOf.get(m.chipId),
        member: m,
      })),
    ];
  }, [links, members]);
  const count = (s: Status) => items.filter((r) => r.status === s).length;

  const rows = useMemo(() => {
    // "(555) 010-0199" finds +15550100199.
    const digits = /^[\d\s()+.-]+$/.test(q) ? q.replace(/\D/g, "") : "";
    const contactOf = (r: Row) => (r.member ? contacts?.[r.member.address] : undefined);
    const value = (r: Row): string | null | undefined => {
      switch (sort.key) {
        case "item": return r.chipId;
        case "status": return String(STATUS[r.status].rank);
        case "contact": return contactOf(r)?.phone ?? contactOf(r)?.email;
        case "wallet": return r.member?.address;
        case "aligned": return r.member?.claimedAt;
      }
    };
    const cmp = (a: Row, b: Row) => {
      const x = value(a), y = value(b);
      return (last(x, y) ?? sort.dir * natural(x!, y!)) || (last(a.chipId, b.chipId) ?? natural(a.chipId!, b.chipId!));
    };
    return items
      .filter((r) => !filter || r.status === filter)
      .filter((r) => !q || (r.chipId ?? "").toLowerCase().includes(q) || !!r.member?.address.includes(q) || !!contactOf(r)?.email?.toLowerCase().includes(q) || (!!digits && !!contactOf(r)?.phone?.includes(digits)))
      .sort(cmp);
  }, [items, filter, q, sort.key, sort.dir, contacts]);

  // Only rows on screen count: a tick hidden by the search or filter never acts.
  const chosen = rows.filter((r) => ticked.has(r.key));
  const chosenNew = chosen.filter((r) => r.status === "new");
  const chosenSet = chosen.filter((r) => r.status === "set");
  const left = rows.filter((r) => r.status === "new");
  // With nothing ticked, copy what's left to write.
  const toCopy = (chosen.length ? chosen : left.length ? left : rows).filter((r) => r.link);
  const urls = toCopy.map((r) => r.link!.url).join("\n");
  const copyLabel = !chosen.length && left.length ? `Copy ${left.length} left to set` : `Copy ${toCopy.length} link${toCopy.length === 1 ? "" : "s"}`;

  function downloadCsv() {
    saveCsv(`${slug}-items`, [
      ["chip_id", "status", "url", "phone", "email", "wallet", "created_at", "set_at", "aligned_at"],
      ...(chosen.length ? chosen : rows).map((r) => [
        r.chipId ?? "", STATUS[r.status].label, r.link?.url ?? "", (r.member && contacts?.[r.member.address]?.phone) ?? "", (r.member && contacts?.[r.member.address]?.email) ?? "",
        r.member?.address ?? "", r.link?.createdAt ?? "", r.link?.setAt ?? "", r.member?.claimedAt ?? "",
      ]),
    ]);
  }

  async function mark(key: string, chipIds: string[], set: boolean) {
    setBusy(key);
    setError(null);
    setNote(null);
    try {
      const d = await api<{ links: Link[]; runs: ChipRun[] }>(`/api/admin/keystones/${slug}/chips`, { method: "PATCH", json: { chipIds, set } });
      setLinks(d.links);
      setRuns(d.runs);
      setTicked(new Set());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function remove(key: string, chipIds: string[]) {
    const n = chipIds.length;
    const them = n === 1 ? "it" : "them";
    if (!confirm(`Delete ${n === 1 ? `the link ${chipIds[0]}` : `${n} links`}? ${n === 1 ? "It stops" : "They stop"} working right away, including in a message you already sent. Adding the same number again brings ${them} back.`)) return;
    setBusy(key);
    setError(null);
    setNote(null);
    try {
      const d = await api<{ links: Link[]; runs: ChipRun[] }>(`/api/admin/keystones/${slug}/chips`, { method: "DELETE", json: { chipIds } });
      setLinks(d.links);
      setRuns(d.runs);
      setTicked(new Set());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function act(m: Member, action: "revoke" | "restore" | "release") {
    const who = chipLinked(m.chipId) ? m.chipId : shortAddr(m.address);
    if (
      action === "release" &&
      !confirm(
        burns
          ? `Release ${who}? Their keystone is burned on chain (the operator wallet pays gas), the member record is deleted, and the item can be aligned by someone new.`
          : `Release ${who}? The member record is deleted and the item can be aligned by someone new.`
      )
    )
      return;
    if (
      action === "revoke" &&
      burns &&
      !m.revoked &&
      !confirm(`Revoke ${shortAddr(m.address)}? Their vault access ends and their keystone is burned on chain (the operator wallet pays gas). Restoring lets them tap their item to secure a new one.`)
    )
      return;
    setBusy(m.address + action);
    setError(null);
    setNote(null);
    try {
      const { members, burned, burnError } = await api<{ members: Member[]; burned?: string[]; burnError?: string }>(
        `/api/admin/keystones/${slug}/members`,
        { method: "PATCH", json: { address: m.address, action } }
      );
      setUnburned((s) => {
        const next = new Set(s);
        if (burnError) next.add(m.address);
        else next.delete(m.address);
        return next;
      });
      const did = action === "release" ? "Released" : "Revoked";
      if (burnError) setError(burnError);
      else if (burned)
        setNote(burned.length ? `${did} ${shortAddr(m.address)} and burned their keystone.` : `${did} ${shortAddr(m.address)}. Their wallet holds no keystone to burn.`);
      // A released item goes back to Set: its chip is already written.
      if (action === "release" && !burnError && !secure) {
        const d = await api<{ links: Link[]; runs: ChipRun[] }>(`/api/admin/keystones/${slug}/chips`).catch(() => null);
        if (d) setLinks(d.links);
      }
      onChange({ members });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const legacy = !secure && loaded && runs.length === 0 && !!keystone.chipsIssuedAt;
  const colSpan = secure ? 6 : 7;

  return (
    <Panel
      title={<>Items <span className="font-normal text-muted-foreground tabular-nums">· {items.length}</span></>}
      help={
        secure
          ? "Secure chips are all programmed alike, so each one appears here when it's first aligned, under its chip UID."
          : "Write each link onto its keystone's chip, then mark it as set. It turns Aligned by itself once someone taps and claims it."
      }
      action={
        !secure && (
          <Button variant={adding ? "ghost" : "primary"} className="h-8" title={adding ? undefined : "Makes more links. The ones you already have stay as they are."} onClick={() => setAdding((v) => !v)}>
            {adding ? "Close" : <><PlusIcon className="size-4" /> Add links</>}
          </Button>
        )
      }
    >
      {!secure && adding && (
        <AddLinks
          slug={slug}
          runs={runs}
          first={runs.length === 0}
          onAdded={(d) => {
            setLinks(d.links);
            setRuns(d.runs);
            setAdding(false);
            setNote(`Added ${d.added} link${d.added === 1 ? "" : "s"}${d.skipped ? ` (${d.skipped} already existed and were kept)` : ""}. Earlier links are unchanged.`);
            onChange();
          }}
        />
      )}
      {legacy && (
        <p className="text-sm text-muted-foreground">
          Links made before links were saved aren&apos;t listed. Add them again with the same ID prefix and numbers: they come out identical, so chips you already wrote keep working. Then mark those as set.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
          <FilterChip label="All" help="Every item, at any stage." value={items.length} on={!filter} onClick={() => setFilter(null)} />
          {(Object.keys(STATUS) as Status[])
            .filter((k) => !secure || k === "aligned" || k === "revoked")
            .map((k) => (
              <FilterChip
                key={k}
                label={STATUS[k].label}
                help={STATUS[k].help}
                value={count(k)}
                warn={k === "new"}
                on={filter === k}
                onClick={() => setFilter((f) => (f === k ? null : k))}
              />
            ))}
        </div>
        <Input
          aria-label="Search items"
          placeholder="Search chip, contact or wallet"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-8 min-w-[200px] flex-1"
        />
        {!secure && chosenNew.length > 0 && (
          <Button variant="primary" className="h-8" busy={busy === "bulk"} disabled={!!busy} onClick={() => mark("bulk", chosenNew.map((r) => r.chipId!), true)}>
            Mark as set ({chosenNew.length})
          </Button>
        )}
        {!secure && !chosenNew.length && chosenSet.length > 0 && (
          <Button className="h-8" busy={busy === "bulk"} disabled={!!busy} onClick={() => mark("bulk", chosenSet.map((r) => r.chipId!), false)}>
            Undo set ({chosenSet.length})
          </Button>
        )}
        {!secure && chosenNew.length > 0 && (
          <Button
            variant="danger"
            className="h-8"
            title="Deletes the ticked New links. They stop working."
            busy={busy === "bulk-delete"}
            disabled={!!busy}
            onClick={() => remove("bulk-delete", chosenNew.map((r) => r.chipId!))}
          >
            Delete ({chosenNew.length})
          </Button>
        )}
        {toCopy.length > 0 && (
          <Button className="h-8" title={chosen.length ? "Copies the ticked items' links, one per line." : "Copies the links, one per line. Tick rows to copy only those."} onClick={() => copy(urls)}>{copied === urls ? "Copied" : copyLabel}</Button>
        )}
        {rows.length > 0 && (
          <Button className="h-8" title="A spreadsheet of the items shown, or only the ticked ones, with status, link, phone, email, wallet and dates." onClick={downloadCsv}>{chosen.length ? `CSV (${chosen.length})` : "Download CSV"}</Button>
        )}
      </div>

      {error && <Notice tone="bad">{error}</Notice>}
      {note && <Notice>{note}</Notice>}
      {contactsFailed && <Notice tone="warn">Some contacts couldn&apos;t be loaded. Reopen this tab to try again.</Notice>}

      <div className="max-h-[70vh] overflow-auto rounded-xl border">
        <Table className="min-w-[860px]">
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              {!secure && (
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="Select all items shown"
                    checked={rows.length > 0 && chosen.length === rows.length ? true : chosen.length ? "indeterminate" : false}
                    onCheckedChange={(on) => setTicked(new Set(on === true ? rows.map((r) => r.key) : []))}
                  />
                </TableHead>
              )}
              <SortHead by="item" sort={sort} help="The chip's ID. The icon beside it copies its link.">Item</SortHead>
              <SortHead by="status" sort={sort} help="New, then Set once you mark it written, then Aligned when a member claims it.">Status</SortHead>
              <SortHead by="contact" sort={sort} help="The phone number or email the member signs in with, or both if they added the other. Click one to copy it.">Contact</SortHead>
              <SortHead by="wallet" sort={sort} help="The member's wallet, which holds the keystone. Click one to copy it.">Wallet</SortHead>
              <SortHead by="aligned" sort={sort} help="When the member claimed it, with the transaction if there is one.">Aligned</SortHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={colSpan} className="py-8 text-center text-muted-foreground">
                  {!loaded
                    ? "Loading items…"
                    : items.length
                      ? "No matches."
                      : secure
                        ? "No keystone has been aligned yet."
                        : "No links yet. Add links to write onto your keystones' chips."}
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => {
              const { member: m, link: l } = r;
              const contact = m && contacts?.[m.address];
              const dash = <span className="text-muted-foreground">—</span>;
              return (
                <TableRow key={r.key}>
                  {!secure && (
                    <TableCell>
                      <Checkbox
                        aria-label={`Select ${r.chipId ?? shortAddr(r.key)}`}
                        checked={ticked.has(r.key)}
                        onCheckedChange={(on) =>
                          setTicked((t) => {
                            const next = new Set(t);
                            if (on === true) next.add(r.key);
                            else next.delete(r.key);
                            return next;
                          })
                        }
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="max-w-[10rem] truncate font-mono" title={r.chipId ? `${r.chipId}${l ? ` · link created ${day(l.createdAt)}` : ""}` : undefined}>
                        {r.chipId ?? <Tip text="Holds the keystone, but no claim record named a chip. Their next tap links it."><span className="cursor-help font-sans text-muted-foreground">No chip linked</span></Tip>}
                      </span>
                      {l && (
                        <button onClick={() => copy(l.url)} className="text-muted-foreground hover:text-foreground" title={`Copy link: ${l.url}`} aria-label={`Copy link for ${l.chipId}`}>
                          {copied === l.url ? <CheckIcon className="size-3.5" /> : <LinkIcon className="size-3.5" />}
                        </button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge tone={r.status === "aligned" ? "good" : r.status === "revoked" ? "bad" : r.status === "new" ? "warn" : undefined}>{STATUS[r.status].label}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {contact ? (
                      [contact.phone, contact.email].filter((c): c is string => !!c).map((c) => (
                        <button key={c} onClick={() => copy(c)} className="block max-w-[13rem] truncate hover:underline" title={`Copy ${c}`}>
                          {copied === c ? "Copied" : c}
                        </button>
                      ))
                    ) : m && !contacts ? (
                      <span className="text-muted-foreground">…</span>
                    ) : (
                      dash
                    )}
                  </TableCell>
                  <TableCell>
                    {m ? (
                      <button onClick={() => copy(m.address)} className="font-mono hover:underline" title={m.address}>
                        {copied === m.address ? "Copied" : shortAddr(m.address)}
                      </button>
                    ) : (
                      dash
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {m ? day(m.claimedAt) : "—"}
                    {m?.txHash && explorer && (
                      <a href={`${explorer}/tx/${m.txHash}`} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-xs hover:text-foreground">
                        tx
                        <ExternalLinkIcon className="size-3" />
                      </a>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      {!m && l && (
                        <Button
                          className="h-8"
                          busy={busy === l.chipId}
                          disabled={!!busy}
                          onClick={() => mark(l.chipId, [l.chipId], !l.setAt)}
                          title={l.setAt ? `Marked as set ${day(l.setAt)}. Click if it isn't on a keystone after all.` : "Mark this link as written onto its keystone."}
                        >
                          {l.setAt ? "Undo set" : "Mark as set"}
                        </Button>
                      )}
                      {r.status === "new" && l && (
                        <Button
                          variant="danger"
                          className="h-8 px-2"
                          aria-label={`Delete link ${l.chipId}`}
                          title="Delete this link. It stops working."
                          busy={busy === `delete:${l.chipId}`}
                          disabled={!!busy}
                          onClick={() => remove(`delete:${l.chipId}`, [l.chipId])}
                        >
                          <Trash2Icon className="size-4" aria-hidden />
                        </Button>
                      )}
                      {m?.revoked && unburned.has(m.address) && (
                        <Button variant="danger" className="h-8" title="Their access ended, but the keystone wasn't burned on chain. Tries again." busy={busy === m.address + "revoke"} onClick={() => act(m, "revoke")}>
                          Retry burn
                        </Button>
                      )}
                      {m &&
                        (m.revoked ? (
                          <Button className="h-8" title={burns ? "Lets them tap their item again to secure a new keystone." : "Gives their vault access back."} busy={busy === m.address + "restore"} onClick={() => act(m, "restore")}>
                            Restore
                          </Button>
                        ) : (
                          <Button variant="danger" className="h-8" busy={busy === m.address + "revoke"} onClick={() => act(m, "revoke")} title={burns ? "Ends their vault access and burns their keystone on chain." : "Ends their vault access."}>
                            {burns ? "Revoke & burn" : "Revoke"}
                          </Button>
                        ))}
                      {m && (
                        <Button className="h-8" title={burns ? "Burns their keystone and deletes the member record, so someone new can align the item." : "Deletes the member record so someone new can align the item."} busy={busy === m.address + "release"} onClick={() => act(m, "release")}>
                          Release
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}

/** Next free number for a prefix after the saved runs, so a new batch continues where the last stopped. */
function nextStart(runs: ChipRun[], prefix: string) {
  const ends = runs.filter((r) => r.prefix === prefix).map((r) => r.start + r.count);
  return ends.length ? Math.max(...ends) : 1;
}

/** Form to add a batch of links; earlier links are never touched. */
function AddLinks({
  slug,
  runs,
  first,
  onAdded,
}: {
  slug: string;
  runs: ChipRun[];
  first: boolean;
  onAdded: (d: { links: Link[]; runs: ChipRun[]; added: number; skipped: number }) => void;
}) {
  const api = useAdminApi();
  const last = runs[runs.length - 1];
  const [prefix, setPrefix] = useState(last?.prefix ?? slug.slice(0, 3).toUpperCase() + "-");
  const [start, setStart] = useState(nextStart(runs, last?.prefix ?? slug.slice(0, 3).toUpperCase() + "-"));
  const [count, setCount] = useState(10);
  const [baseUrl, setBaseUrl] = useState(last?.baseUrl ?? (typeof window !== "undefined" ? window.location.origin : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clean = prefix.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20);
  const pad = (n: number) => `${clean}${String(n).padStart(4, "0")}`;

  async function add() {
    setBusy(true);
    setError(null);
    try {
      onAdded(await api(`/api/admin/keystones/${slug}/chips`, { method: "POST", json: { prefix, start, count, baseUrl } }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border bg-background p-4">
      {first && (
        <p className="mb-4 flex items-start gap-2 rounded-md border border-amber/40 px-3 py-2 text-xs text-amber">
          <LockIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            These chips open <span className="font-mono">/x/{slug}</span>. Making them locks this keystone&apos;s link for good: it can&apos;t be changed afterwards (the name still can).
          </span>
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-[1fr_100px_100px_2fr_auto] sm:items-end">
        <Field label="ID prefix" help="Starts every item's ID, like ABC-0001.">
          <Input
            className="font-mono"
            value={prefix}
            onChange={(e) => {
              setPrefix(e.target.value);
              setStart(nextStart(runs, e.target.value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20)));
            }}
          />
        </Field>
        <Field label="Start #" help="The first item's number. It continues from your last batch.">
          <Input type="number" min={0} value={start} onChange={(e) => setStart(+e.target.value)} />
        </Field>
        <Field label="Count" help="How many links to make, up to 1000.">
          <Input type="number" min={1} max={1000} value={count} onChange={(e) => setCount(+e.target.value)} />
        </Field>
        <Field label="Public site URL" help="The site the chips open. Must start with https://.">
          <Input className="font-mono" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://yourdomain.com" />
        </Field>
        <Button variant="primary" busy={busy} onClick={add}>
          Add {count > 0 ? count : ""} link{count === 1 ? "" : "s"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Makes {pad(start)}{count > 1 ? ` to ${pad(start + Math.max(1, count) - 1)}` : ""}.
      </p>
      {error && <div className="mt-3"><Notice tone="bad">{error}</Notice></div>}
    </div>
  );
}

/** A status with its count; click to show only those items. */
function FilterChip({ label, help, value, on, warn, onClick }: { label: string; help: string; value: number; on: boolean; warn?: boolean; onClick: () => void }) {
  return (
    <Tip text={help}>
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm transition-colors",
        on ? "border-ring bg-secondary" : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
      )}
    >
      {label}
      <span className={cn("font-semibold tabular-nums", warn && value > 0 ? "text-amber" : "text-foreground")}>{value.toLocaleString()}</span>
    </button>
    </Tip>
  );
}

/** Choose which chip type opens a claim session for this keystone. */
function ChipSecurityPanel({
  keystone,
  onChange,
}: {
  keystone: Keystone;
  onChange: (next?: Partial<Detail>) => void;
}) {
  const api = useAdminApi();
  const current: ChipSecurity = keystone.chipSecurity ?? "static";
  const [busy, setBusy] = useState<ChipSecurity | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(mode: ChipSecurity) {
    if (mode === current) return;
    const warning =
      mode === "ntag424"
        ? "Switch to NTAG 424 DNA? Static chip links for this keystone will stop working."
        : "Switch to static links? Static links can be copied; secure chips will stop working until you switch back.";
    if (!confirm(warning)) return;
    setBusy(mode);
    setError(null);
    try {
      const exp = await api<Keystone>(`/api/admin/keystones/${keystone.slug}`, {
        method: "PATCH",
        json: { chipSecurity: mode },
      });
      onChange({ keystone: exp });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const options: { mode: ChipSecurity; title: string; body: string }[] = [
    {
      mode: "static",
      title: "Static links",
      body: "NTAG 213/215. Cheap, write with any phone. A copied link can be reused until the chip is claimed.",
    },
    {
      mode: "ntag424",
      title: "Secure · NTAG 424 DNA",
      body: "The chip signs every tap. Copied or replayed links are rejected — only a real tap works.",
    },
  ];

  return (
    <Panel
      className="gap-1.5 py-3"
      title="Chip type"
      help="The kind of NFC chip in your items. It decides how links are made and whether a copied link works."
      action={
        <div className="flex flex-wrap justify-end gap-1.5">
          {options.map((o) => (
            <Tip key={o.mode} text={o.body}>
            <button
              type="button"
              onClick={() => choose(o.mode)}
              disabled={busy !== null}
              aria-pressed={current === o.mode}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm transition-colors",
                current === o.mode ? "border-ring bg-secondary font-medium" : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
              )}
            >
              {current === o.mode && <CheckIcon className="size-3.5" />}
              {busy === o.mode ? "Saving…" : o.title}
            </button>
            </Tip>
          ))}
        </div>
      }
    >
      {error && <Notice tone="bad">{error}</Notice>}
    </Panel>
  );
}

type Sheet = {
  urlTemplate: string;
  keys: { key0AppMaster: string; key1SdmMetaRead: string; key2SdmFileRead: string };
  sdm: {
    file: string;
    options: string;
    metaReadKey: string;
    fileReadKey: string;
    piccDataOffset: { decimal: number; hex: string };
    macInputOffset: { decimal: number; hex: string };
    macOffset: { decimal: number; hex: string };
    note: string;
  };
};

/** Programming sheet for NTAG 424 DNA chips (URL template, keys, SDM offsets). */
function Ntag424Sheet({ slug }: { slug: string }) {
  const api = useAdminApi();
  const { copy, copied } = useCopy();
  const [baseUrl, setBaseUrl] = useState(typeof window !== "undefined" ? window.location.origin : "");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setBusy(true);
    setError(null);
    try {
      setSheet(
        await api<Sheet>(`/api/admin/keystones/${slug}/chips/ntag424?baseUrl=${encodeURIComponent(baseUrl)}`)
      );
    } catch (e: any) {
      setError(e.message);
      setSheet(null);
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!sheet) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ keystone: slug, ...sheet }, null, 2)], { type: "application/json" }));
    a.download = `${slug}-ntag424-programming.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const row = (label: string, value: string, mono = true) => (
    <div className="flex items-start justify-between gap-3 border-b py-2 last:border-0">
      <span className="shrink-0 text-sm text-muted-foreground">{label}</span>
      <button
        onClick={() => copy(value)}
        className={`min-w-0 break-all text-right text-sm hover:text-foreground ${mono ? "font-mono" : ""}`}
        title="Copy"
      >
        {copied === value ? "Copied" : value}
      </button>
    </div>
  );

  return (
    <Panel
      title="Program NTAG 424 DNA chips"
      help="Every chip for this keystone is programmed identically: the same URL template, keys and settings. Send the sheet to your chip supplier, or program chips yourself with NXP TagXplorer and a USB reader. Each chip's UID becomes its ID in the items list."
    >
      <p className="mb-4 flex items-start gap-2 rounded-md border border-amber/40 px-3 py-2 text-xs text-amber">
        <LockIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          These chips open <span className="font-mono">/x/{slug}</span>. Making them locks this keystone&apos;s link for good: it can&apos;t be changed afterwards (the name still can).
        </span>
      </p>

      {/* The hint sits under the whole row so the button lines up with the URL box, not the hint. */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <Field label="Public site URL" help="The site the chips open. Must start with https://.">
            <Input className="font-mono" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://yourdomain.com" />
          </Field>
        </div>
        <Button variant="primary" busy={busy} onClick={load} className="h-9">
          {sheet ? "Refresh sheet" : "Show programming sheet"}
        </Button>
      </div>

      {error && <div className="mt-3"><Notice tone="bad">{error}</Notice></div>}

      {sheet && (
        <div className="mt-5 space-y-4">
          <Notice tone="warn">
            These keys let anyone program chips that unlock this keystone. Share them only with your chip
            supplier, and never post them publicly.
          </Notice>

          <div>
            <div className="mb-1 text-xs text-muted-foreground">NDEF URL (URI record)</div>
            {row("Template", sheet.urlTemplate)}
          </div>

          <div>
            <div className="mb-1 text-xs text-muted-foreground">AES-128 keys</div>
            {row("Key 0 · app master", sheet.keys.key0AppMaster)}
            {row("Key 1 · SDM meta read", sheet.keys.key1SdmMetaRead)}
            {row("Key 2 · SDM file read", sheet.keys.key2SdmFileRead)}
          </div>

          <div>
            <div className="mb-1 text-xs text-muted-foreground">SDM file settings</div>
            {row("File", sheet.sdm.file, false)}
            {row("Mirroring", sheet.sdm.options, false)}
            {row("Meta read key", sheet.sdm.metaReadKey, false)}
            {row("File read key", sheet.sdm.fileReadKey, false)}
            {row("PICCDataOffset", `${sheet.sdm.piccDataOffset.hex} (${sheet.sdm.piccDataOffset.decimal})`)}
            {row("SDMMACInputOffset", `${sheet.sdm.macInputOffset.hex} (${sheet.sdm.macInputOffset.decimal})`)}
            {row("SDMMACOffset", `${sheet.sdm.macOffset.hex} (${sheet.sdm.macOffset.decimal})`)}
            <p className="mt-2 text-xs text-muted-foreground">{sheet.sdm.note} Read access to the NDEF file stays free (Eh) so phones can open the link.</p>
          </div>

          <div className="flex justify-end">
            <Button onClick={download}>Download sheet (JSON)</Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
