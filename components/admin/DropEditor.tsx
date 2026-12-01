"use client";

import GlowBars from "@/components/GlowBars";
import { useRef, useState } from "react";
import { PlusIcon, QrCodeIcon, SendIcon, Trash2Icon, UploadIcon, XIcon } from "lucide-react";
import { DROP_LIMITS, UNTITLED_DROP, dropIsOut, formatDropTime, itemDrop } from "@/lib/drops";
import { GALLERY_LIMITS, KIND_LABEL, QR_LIMITS, cleanQrUrl, formatDuration } from "@/lib/gallery";
import { galleryKind, type Drop, type Keystone, type Member } from "@/lib/keystones";
import { useAuthedFetch } from "@/lib/useAccess";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ACCEPT, measure, rejection, uploadFiles } from "./DropsTab";
import { Badge, Button, Field, Notice, Panel, shortAddr, useAdminApi } from "./ui";

/** `datetime-local` value for a time, in this browser's zone. */
function localInput(t: number) {
  const d = new Date(t - new Date(t).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

/** Where a drop stands, for its badge. */
export function dropState(d: Drop, now = Date.now()): { label: string; tone: "neutral" | "good" | "warn" } {
  if (d.status === "draft") return { label: "Draft", tone: "neutral" };
  if (d.original) return { label: "Original", tone: "good" };
  return dropIsOut(d, now) ? { label: "Sent", tone: "good" } : { label: "Scheduled", tone: "warn" };
}

const dropName = (d: Drop) => d.title || (d.status === "draft" ? "Untitled draft" : "Untitled");

/**
 * Every drop: drafts first, then sent and scheduled ones newest first, then
 * the original set. Selecting one opens it in the editor; New drop starts a
 * draft.
 */
export function DropList({
  keystone,
  drops,
  selected,
  onSelect,
  onSaved,
}: {
  keystone: Keystone;
  drops: Drop[];
  selected: string | null;
  onSelect: (id: string) => void;
  onSaved: (exp: Keystone, select?: string) => void;
}) {
  const api = useAdminApi();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = Date.now();

  async function create() {
    setCreating(true);
    setError(null);
    try {
      const before = new Set((keystone.drops ?? []).map((d) => d.id));
      const exp = await api<Keystone>(`/api/admin/keystones/${keystone.slug}/drops`, { method: "POST", json: { draft: true } });
      onSaved(exp, exp.drops?.find((d) => !before.has(d.id))?.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <Panel
      title={drops.length ? `${drops.length} drop${drops.length === 1 ? "" : "s"}` : "Drops"}
      action={
        <Button variant="primary" busy={creating} onClick={create}>
          <PlusIcon />
          New drop
        </Button>
      }
    >
      {error && <Notice tone="bad">{error}</Notice>}
      {drops.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nothing in the vault yet. Start with a new drop.</p>
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {drops.map((d) => {
            const n = keystone.gallery.filter((g) => itemDrop(g) === d.id).length;
            const state = dropState(d, now);
            const on = selected === d.id;
            return (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => onSelect(d.id)}
                  aria-pressed={on}
                  className={`w-full rounded-md px-2 py-2 text-left transition-colors ${on ? "bg-secondary" : "hover:bg-secondary/50"}`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`truncate text-sm font-medium ${d.title ? "" : "text-muted-foreground"}`}>{dropName(d)}</span>
                    <Badge tone={state.tone}>{state.label}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {d.status === "draft"
                      ? `Not out yet · ${n} item${n === 1 ? "" : "s"}`
                      : d.original
                        ? `In the vault from the start · ${n} item${n === 1 ? "" : "s"}`
                        : `${dropIsOut(d, now) ? "Sent" : "Goes out"} ${formatDropTime(d.sendAt)} · ${n} item${n === 1 ? "" : "s"}`}
                    {" · "}
                    {d.members ? `${d.members.length} chosen member${d.members.length === 1 ? "" : "s"}` : "every holder"}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/**
 * One drop, editable whether it's a draft or already out: its items (add
 * files and QR codes, which upload right away; remove items), title and note,
 * who gets it and when. A draft is saved as you go and published with Commit;
 * a committed drop's changes reach members as soon as they're saved.
 */
export function DropEditor({
  keystone,
  drop,
  members,
  onSaved,
  onDeleted,
}: {
  keystone: Keystone;
  drop: Drop;
  members: Member[];
  onSaved: (exp: Keystone) => void;
  onDeleted: (exp: Keystone) => void;
}) {
  const api = useAdminApi();
  const authedFetch = useAuthedFetch();
  const input = useRef<HTMLInputElement>(null);
  const path = `/api/admin/keystones/${keystone.slug}/drops`;
  const isDraft = drop.status === "draft";
  const now = Date.now();
  const scheduled = !drop.original && Date.parse(drop.sendAt) > now;

  // The form starts from what's saved; Save / Commit sends it.
  const [title, setTitle] = useState(drop.title ?? "");
  const [note, setNote] = useState(drop.note ?? "");
  const [audience, setAudience] = useState<"all" | "chosen">(drop.members ? "chosen" : "all");
  const [chosen, setChosen] = useState<Set<string>>(new Set(drop.members ?? []));
  const [timing, setTiming] = useState<"now" | "later">(scheduled ? "later" : "now");
  const [when, setWhen] = useState(() => localInput(scheduled ? Date.parse(drop.sendAt) : now + 86_400_000));
  const [qr, setQr] = useState<{ url: string; label: string; text: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const items = keystone.gallery.filter((g) => itemDrop(g) === drop.id);
  const active = members.filter((m) => !m.revoked);
  // Members the drop was saved with who are no longer active stay chosen, so saving doesn't drop them silently.
  const listed = [...active, ...members.filter((m) => m.revoked && chosen.has(m.address))];

  const sendAt = timing === "later" ? (Date.parse(when) ? new Date(when).toISOString() : "") : null;
  const fields = {
    title,
    note,
    members: audience === "chosen" ? [...chosen] : null,
    // The time only changes when it's (re)scheduled, a scheduled drop goes out now, or a draft is saved.
    ...(timing === "later" || isDraft || scheduled ? { sendAt } : {}),
  };
  const dirty =
    title.trim() !== (drop.title ?? "") ||
    note.trim() !== (drop.note ?? "") ||
    (audience === "chosen") !== !!drop.members ||
    (audience === "chosen" && [...chosen].sort().join() !== [...(drop.members ?? [])].sort().join()) ||
    (timing === "later") !== scheduled ||
    (timing === "later" && Math.floor(Date.parse(when) / 60_000) !== Math.floor(Date.parse(drop.sendAt) / 60_000));

  const problem =
    audience === "chosen" && chosen.size === 0
      ? "Pick at least one member"
      : timing === "later" && !(Date.parse(when) > now)
        ? "Pick a time in the future"
        : null;

  async function run(label: string, fn: () => Promise<string | void>) {
    setBusy(label);
    setError(null);
    setDone(null);
    try {
      const message = await fn();
      if (message) setDone(message);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const patch = (json: object) => api<Keystone>(path, { method: "PATCH", json: { id: drop.id, ...json } });

  /** Files are uploaded and added to the drop straight away (checked first, so the design lab uploads nothing). */
  async function addFiles(list: FileList | File[]) {
    const files = Array.from(list);
    if (!files.length) return;
    const sizes = await Promise.all(files.map(measure));
    const problems = files.map((f, i) => rejection(f, sizes[i])).filter(Boolean);
    if (problems.length) return setError(problems.join(" · "));
    run(`Uploading ${files.length} file${files.length === 1 ? "" : "s"}…`, async () => {
      await patch({ check: true });
      const uploaded = await uploadFiles(authedFetch, keystone.slug, files, "gallery", sizes);
      onSaved(await patch({ items: uploaded }));
    });
  }

  function addQr() {
    if (!qr) return;
    if (!cleanQrUrl(qr.url)) return setError("Enter a full link starting with https://");
    run("Adding QR code…", async () => {
      onSaved(await patch({ qrs: [qr] }));
      setQr(null);
    });
  }

  const removeItem = (src: string, name: string) =>
    confirm(`Remove “${name}” from this drop? ${isDraft ? "" : "Members lose it. "}Its file is deleted.`) &&
    run("Removing…", async () => onSaved(await patch({ remove: [src] })));

  const save = () =>
    run("Saving…", async () => {
      onSaved(await patch(fields));
      return isDraft ? "Draft saved. Members see nothing until you commit it." : "Saved. Members see the change now.";
    });

  const commit = () => {
    if (!items.length) return setError("Add at least one item before committing");
    const who = audience === "chosen" ? `${chosen.size} chosen member${chosen.size === 1 ? "" : "s"}` : "every holder";
    const at = timing === "later" && sendAt ? `on ${formatDropTime(sendAt)}` : "now";
    if (!confirm(`Commit “${title.trim() || UNTITLED_DROP}”? ${items.length} item${items.length === 1 ? "" : "s"} go out to ${who} ${at}.`)) return;
    run("Committing…", async () => {
      onSaved(await patch({ ...fields, commit: true }));
      return timing === "later" && sendAt ? `Committed. It goes out ${formatDropTime(sendAt)}.` : "Committed. It's in members' vaults now.";
    });
  };

  const sendNow = () => run("Sending…", async () => onSaved(await patch({ sendAt: null })));

  const remove = () => {
    const what = drop.original ? "the original set" : `“${dropName(drop)}”`;
    if (!confirm(`Delete ${what}? Its ${items.length} item${items.length === 1 ? "" : "s"} are removed from the vault and their files deleted.`)) return;
    run("Deleting…", async () => onDeleted(await api<Keystone>(path, { method: "DELETE", json: { id: drop.id } })));
  };

  const state = dropState(drop, now);

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          {drop.original ? "Original set" : isDraft ? "Draft" : "Drop"}
          <Badge tone={state.tone}>{state.label}</Badge>
        </span>
      }
      action={
        <Button variant="danger" busy={busy === "Deleting…"} onClick={remove} aria-label="Delete this drop">
          <Trash2Icon />
        </Button>
      }
    >
      <div className="space-y-4">
        {isDraft ? (
          <p className="text-xs text-muted-foreground">Members see nothing until you commit it. Files upload as you add them.</p>
        ) : drop.original ? (
          <p className="text-xs text-muted-foreground">What the vault had before drops. Changes reach members as soon as they&apos;re saved; it&apos;s never marked New.</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {scheduled ? `Committed · goes out ${formatDropTime(drop.sendAt)}.` : `Committed · sent ${formatDropTime(drop.sendAt)}.`} Changes reach members as soon as
            they&apos;re saved.
          </p>
        )}

        {/* ── Items ── */}
        <div>
          <span className="text-sm font-medium">Items</span>
          {items.length > 0 && (
            <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
              {items.map((g) => {
                const kind = galleryKind(g);
                const key = g.key ?? g.src;
                return (
                  <li key={key} className="group relative aspect-square overflow-hidden rounded-md border bg-secondary/40">
                    {kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={g.src} alt="" className="h-full w-full object-cover" />
                    ) : kind === "video" ? (
                      <video src={g.src} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    ) : kind === "qr" ? (
                      <div className="flex h-full flex-col items-start gap-1 p-2 text-[11px] text-muted-foreground">
                        <QrCodeIcon className="size-4" />
                        {KIND_LABEL.qr}
                      </div>
                    ) : (
                      <div className="flex h-full flex-col justify-end p-2 text-[11px] text-muted-foreground">
                        {KIND_LABEL.audio} · {formatDuration(g.duration)}
                      </div>
                    )}
                    <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1.5 py-0.5 text-[10px] text-white">{g.alt}</span>
                    <button
                      type="button"
                      onClick={() => removeItem(key, g.alt)}
                      aria-label={`Remove ${g.alt}`}
                      className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => !busy && input.current?.click()}
            className={`mt-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-6 text-center transition-colors ${
              dragging ? "border-ring bg-secondary/50" : "border-input hover:border-ring hover:bg-secondary/30"
            }`}
          >
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <UploadIcon className="size-5 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">Drop photos, short clips or audio notes here, or click to add</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Photos up to {GALLERY_LIMITS.image.bytes / (1024 * 1024)} MB · clips up to {GALLERY_LIMITS.video.seconds} s · audio up to{" "}
              {GALLERY_LIMITS.audio.seconds / 60} min · stored privately
            </p>
          </div>

          <div className="mt-2">
            {qr ? (
              <div className="space-y-3 rounded-lg border p-3">
                <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                  <Field label="QR link">
                    <Input type="url" inputMode="url" placeholder="https://" value={qr.url} maxLength={QR_LIMITS.url} onChange={(e) => setQr((q) => q && { ...q, url: e.target.value })} />
                  </Field>
                  <Field label="Label">
                    <Input placeholder="e.g. Afterparty RSVP" value={qr.label} maxLength={QR_LIMITS.label} onChange={(e) => setQr((q) => q && { ...q, label: e.target.value })} />
                  </Field>
                </div>
                <Field label="Front text" hint={`Optional, up to ${QR_LIMITS.text} characters. Holders tap the card to turn it over to the code.`}>
                  <Textarea
                    className="h-16 resize-none py-2"
                    placeholder="e.g. Show this at the door on night two for early entry."
                    value={qr.text}
                    maxLength={QR_LIMITS.text}
                    onChange={(e) => setQr((q) => q && { ...q, text: e.target.value })}
                  />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button onClick={() => setQr(null)}>Cancel</Button>
                  <Button variant="primary" busy={busy === "Adding QR code…"} disabled={!qr.url.trim()} onClick={addQr}>
                    Add QR code
                  </Button>
                </div>
              </div>
            ) : (
              <Button onClick={() => setQr({ url: "", label: "", text: "" })}>
                <QrCodeIcon />
                Add a QR code
              </Button>
            )}
          </div>
        </div>

        {/* ── Details ── */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" hint={drop.original ? "Shown only here in the console" : `Optional · shown above it while it's new (“${UNTITLED_DROP}” otherwise)`}>
            <Input placeholder="e.g. Night two, the full set" value={title} maxLength={DROP_LIMITS.title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Note" hint="Optional">
            <Input placeholder="e.g. Thanks for coming out." value={note} maxLength={DROP_LIMITS.note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Who gets it">
            <ToggleGroup type="single" variant="outline" size="sm" value={audience} onValueChange={(v) => v && setAudience(v as "all" | "chosen")} className="w-full">
              <ToggleGroupItem value="all" className="flex-1">Every holder</ToggleGroupItem>
              <ToggleGroupItem value="chosen" className="flex-1">Chosen members</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Field label="When" hint={timing === "later" ? "Your time zone. Members see it from then on." : undefined}>
            <div className="space-y-2">
              <ToggleGroup type="single" variant="outline" size="sm" value={timing} onValueChange={(v) => v && setTiming(v as "now" | "later")} className="w-full">
                <ToggleGroupItem value="now" className="flex-1">{isDraft ? "On commit" : drop.original || !scheduled ? "Out now" : "Now"}</ToggleGroupItem>
                <ToggleGroupItem value="later" className="flex-1">Schedule</ToggleGroupItem>
              </ToggleGroup>
              {timing === "later" && <Input type="datetime-local" value={when} min={localInput(now)} onChange={(e) => setWhen(e.target.value)} />}
            </div>
          </Field>
        </div>

        {audience === "all" ? (
          <p className="text-xs text-muted-foreground">
            Everyone who holds this keystone, including members who claim later. {active.length} member{active.length === 1 ? "" : "s"} today.
          </p>
        ) : listed.length === 0 ? (
          <Notice tone="warn">No members yet. Chosen-member drops go to members listed on the Members tab.</Notice>
        ) : (
          <div className="rounded-lg border">
            <div className="flex items-center justify-between border-b px-3 py-2 text-xs text-muted-foreground">
              <span>
                {chosen.size} of {listed.length} chosen
              </span>
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => setChosen(chosen.size === listed.length ? new Set() : new Set(listed.map((m) => m.address)))}
              >
                {chosen.size === listed.length ? "Clear" : "Choose all"}
              </button>
            </div>
            <ul className="max-h-56 overflow-y-auto py-1">
              {listed.map((m) => (
                <li key={m.address}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-1.5 text-sm hover:bg-secondary/40">
                    <Checkbox
                      checked={chosen.has(m.address)}
                      onCheckedChange={(on) =>
                        setChosen((prev) => {
                          const next = new Set(prev);
                          if (on) next.add(m.address);
                          else next.delete(m.address);
                          return next;
                        })
                      }
                    />
                    <span className="font-mono" title={m.address}>
                      {shortAddr(m.address)}
                    </span>
                    {m.revoked && <Badge tone="bad">Revoked</Badge>}
                    <span className="ml-auto text-xs text-muted-foreground">
                      claimed {new Date(m.claimedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <Notice tone="bad">{error}</Notice>}
        {done && <Notice>{done}</Notice>}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
          {busy ? <GlowBars size="sm" label={busy} className="text-muted-foreground" /> : problem && <span className="text-xs text-muted-foreground">{problem}</span>}
          {!isDraft && scheduled && (
            <Button busy={busy === "Sending…"} disabled={!!busy || dirty} onClick={sendNow} title={dirty ? "Save your changes first" : undefined}>
              Send now
            </Button>
          )}
          <Button variant={isDraft ? "ghost" : "primary"} busy={busy === "Saving…"} disabled={!!busy || !dirty || !!problem} onClick={save}>
            {isDraft ? "Save draft" : "Save changes"}
          </Button>
          {isDraft && (
            <Button variant="primary" busy={busy === "Committing…"} disabled={!!busy || !!problem || items.length === 0} onClick={commit}>
              <SendIcon />
              {timing === "later" ? "Commit and schedule" : "Commit"}
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}
