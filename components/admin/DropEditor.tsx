"use client";

import GlowBars from "@/components/GlowBars";
import { useEffect, useRef, useState } from "react";
import { CheckIcon, PlusIcon, QrCodeIcon, SendIcon, Trash2Icon, UploadIcon, XIcon } from "lucide-react";
import { DROP_LIMITS, dropIsOut, formatDropTime, itemDrop } from "@/lib/drops";
import { GALLERY_LIMITS, QR_LIMITS, cleanQrUrl } from "@/lib/gallery";
import type { Drop, Keystone, Member, ThemeMedia, VaultLook } from "@/lib/keystones";
import { STYLE_LIMITS } from "@/lib/appearance";
import StyleControls from "./StyleControls";
import { useAuthedFetch } from "@/lib/useAccess";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { HelpLabel, Tip } from "@/components/ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ACCEPT, measure, rejection, uploadEach, type Measured, type UploadStatus } from "./DropsTab";
import MediaPicker from "./MediaPicker";
import QrFrontFields, { qrFrontDraft, qrFrontPayload, qrFrontProblem, type QrFrontDraft } from "./QrFrontFields";
import { Badge, Button, Field, Notice, Panel, shortAddr, useAdminApi } from "./ui";

/** One file in the drop's upload list: what it is and where it stands. */
type UploadRow = {
  id: number;
  file: File;
  size: Measured;
  status: UploadStatus | { state: "saving" } | { state: "done" } | { state: "rejected"; error: string };
};

let uploadIds = 0;

const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** The status line under a file in the upload list. */
function uploadLabel(s: UploadRow["status"]): { text: string; tone: string } {
  switch (s.state) {
    case "waiting":
      return { text: "Waiting…", tone: "text-muted-foreground" };
    case "uploading":
      return { text: `Uploading · ${Math.round(s.progress * 100)}%`, tone: "text-muted-foreground" };
    case "uploaded":
    case "saving":
      return { text: "Uploaded, adding to the drop…", tone: "text-muted-foreground" };
    case "done":
      return { text: "Added to this drop", tone: "text-emerald" };
    case "failed":
      return { text: `Didn't upload: ${s.error}`, tone: "text-rose" };
    case "rejected":
      return { text: s.error, tone: "text-rose" };
  }
}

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
      help="Each drop is a set of items sent to members' vaults, to everyone or to chosen members, now or later."
      action={
        <Button variant="primary" title="Starts a draft. Members see nothing until you commit it." busy={creating} onClick={create}>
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
 * One drop, editable whether it's a draft or already out, top to bottom: its
 * banner, name, Upload items (files and QR codes, which upload right away),
 * its gallery grid (passed in), then who gets it, when, and Save / Commit. A draft is saved as you go and published with Commit;
 * a committed drop's changes reach members as soon as they're saved.
 */
export function DropEditor({
  keystone,
  drop,
  members,
  onSaved,
  onDeleted,
  gallery,
  orderDirty = false,
  onSaveOrder,
  onLookDraft,
}: {
  keystone: Keystone;
  drop: Drop;
  members: Member[];
  /** This drop's gallery grid, shown after Upload items. */
  gallery?: React.ReactNode;
  /** The gallery's order was changed and isn't saved yet: Save (and Commit) save it too. */
  orderDirty?: boolean;
  onSaveOrder?: () => Promise<Keystone>;
  /** The vault look as it's being edited (for the live preview); null when it matches what's saved. */
  onLookDraft?: (look: VaultLook | null) => void;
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
  const [look, setLook] = useState<VaultLook>(drop.look ?? {});
  const [audience, setAudience] = useState<"all" | "chosen">(drop.members ? "chosen" : "all");
  const [chosen, setChosen] = useState<Set<string>>(new Set(drop.members ?? []));
  const [timing, setTiming] = useState<"now" | "later">(scheduled ? "later" : "now");
  const [when, setWhen] = useState(() => localInput(scheduled ? Date.parse(drop.sendAt) : now + 86_400_000));
  const [qr, setQr] = useState<{ url: string; label: string; front: QrFrontDraft } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const setStatus = (id: number, status: UploadRow["status"]) => setUploads((rows) => rows.map((r) => (r.id === id ? { ...r, status } : r)));

  const items = keystone.gallery.filter((g) => itemDrop(g) === drop.id);
  const active = members.filter((m) => !m.revoked);
  // Members the drop was saved with who are no longer active stay chosen, so saving doesn't drop them silently.
  const listed = [...active, ...members.filter((m) => m.revoked && chosen.has(m.address))];

  const sendAt = timing === "later" ? (Date.parse(when) ? new Date(when).toISOString() : "") : null;
  const lookDirty = sameLook(look, drop.look) === false;
  const fields = {
    title,
    note,
    ...(lookDirty ? { look: hasLook(look) ? look : null } : {}),
    members: audience === "chosen" ? [...chosen] : null,
    // The time only changes when it's (re)scheduled, a scheduled drop goes out now, or a draft is saved.
    ...(timing === "later" || isDraft || scheduled ? { sendAt } : {}),
  };
  const fieldsDirty =
    lookDirty ||
    title.trim() !== (drop.title ?? "") ||
    note.trim() !== (drop.note ?? "") ||
    (audience === "chosen") !== !!drop.members ||
    (audience === "chosen" && [...chosen].sort().join() !== [...(drop.members ?? [])].sort().join()) ||
    (timing === "later") !== scheduled ||
    (timing === "later" && Math.floor(Date.parse(when) / 60_000) !== Math.floor(Date.parse(drop.sendAt) / 60_000));

  const dirty = fieldsDirty || orderDirty;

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

  /**
   * Files are uploaded and added to the drop straight away, each with its own
   * status. Files that can't go in (wrong type, too big, too long) are listed
   * with the reason and the rest still upload; failed ones can be retried.
   */
  async function addFiles(list: FileList | File[]) {
    const files = Array.from(list);
    if (!files.length || busy) return;
    const sizes = await Promise.all(files.map(measure));
    const rows: UploadRow[] = files.map((file, i) => {
      const why = rejection(file, sizes[i]);
      return { id: ++uploadIds, file, size: sizes[i], status: why ? { state: "rejected", error: why } : { state: "waiting" } };
    });
    // Finished rows from earlier batches make way for this one.
    setUploads((prev) => [...prev.filter((r) => r.status.state !== "done"), ...rows]);
    upload(rows.filter((r) => r.status.state === "waiting"));
  }

  function upload(rows: UploadRow[]) {
    if (!rows.length) return;
    run(`Uploading ${rows.length} file${rows.length === 1 ? "" : "s"}…`, async () => {
      try {
        await patch({ check: true });
      } catch (e) {
        const error = e instanceof Error ? e.message : "This drop can't take files right now";
        rows.forEach((r) => setStatus(r.id, { state: "failed", error }));
        throw e;
      }
      const results = await uploadEach(
        authedFetch,
        keystone.slug,
        rows.map((r) => r.file),
        "gallery",
        rows.map((r) => r.size),
        (i, status) => setStatus(rows[i].id, status)
      );
      const ok = rows.filter((_, i) => results[i]);
      const failed = rows.length - ok.length;
      if (ok.length) {
        ok.forEach((r) => setStatus(r.id, { state: "saving" }));
        try {
          onSaved(await patch({ items: results.filter(Boolean) }));
        } catch (e) {
          const error = e instanceof Error ? e.message : "Couldn't add it to the drop";
          ok.forEach((r) => setStatus(r.id, { state: "failed", error }));
          throw e;
        }
        ok.forEach((r) => setStatus(r.id, { state: "done" }));
      }
      if (failed) throw new Error(`${failed} of ${rows.length} file${rows.length === 1 ? "" : "s"} didn't upload. Retry them below.`);
      return `${ok.length} file${ok.length === 1 ? "" : "s"} added`;
    });
  }

  function retry(rows: UploadRow[]) {
    const again = rows.map((r) => ({ ...r, status: { state: "waiting" } as const }));
    setUploads((prev) => prev.map((r) => again.find((a) => a.id === r.id) ?? r));
    upload(again);
  }

  const failedUploads = uploads.filter((r) => r.status.state === "failed");
  const uploadsSettled = uploads.every((r) => ["done", "failed", "rejected"].includes(r.status.state));

  function addQr() {
    if (!qr) return;
    if (!cleanQrUrl(qr.url)) return setError("Enter a full link starting with https://");
    const problem = qrFrontProblem(qr.front);
    if (problem) return setError(problem);
    run("Adding QR code…", async () => {
      onSaved(await patch({ qrs: [{ url: qr.url, label: qr.label, ...qrFrontPayload(qr.front) }] }));
      setQr(null);
    });
  }

  // The preview follows the look while it's being edited.
  useEffect(() => {
    onLookDraft?.(lookDirty ? look : null);
  }, [look, lookDirty, onLookDraft]);
  /** One look setting; undefined clears it. */
  const setLookField = (patch: Partial<VaultLook>) => setLook((l) => ({ ...l, ...patch }));

  /** Saves right away, like the vault banner. */
  const setBanner = (m: ThemeMedia | undefined) =>
    run(m ? "Saving banner…" : "Removing banner…", async () => {
      onSaved(await patch({ banner: m ?? null }));
    });

  /** The gallery's new order first (if any), then the form. */
  const saveOrder = async () => {
    if (orderDirty && onSaveOrder) await onSaveOrder();
  };

  const save = () =>
    run("Saving…", async () => {
      await saveOrder();
      if (fieldsDirty || isDraft) onSaved(await patch(fields));
      return isDraft ? "Draft saved. Members see nothing until you commit it." : "Saved. Members see the change now.";
    });

  const commit = () => {
    if (!items.length) return setError("Add at least one item before committing");
    const who = audience === "chosen" ? `${chosen.size} chosen member${chosen.size === 1 ? "" : "s"}` : "every holder";
    const at = timing === "later" && sendAt ? `on ${formatDropTime(sendAt)}` : "now";
    if (!confirm(`Commit ${title.trim() ? `“${title.trim()}”` : "this drop"}? ${items.length} item${items.length === 1 ? "" : "s"} go out to ${who} ${at}.`)) return;
    run("Committing…", async () => {
      await saveOrder();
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
      help={
        isDraft
          ? "Members see nothing until you commit it. Files upload as you add them."
          : drop.original
            ? "What the vault had before drops. Changes reach members as soon as they're saved; it's never marked New."
            : "Changes reach members as soon as they're saved."
      }
      action={
        <Button variant="danger" title="Delete this drop" busy={busy === "Deleting…"} onClick={remove} aria-label="Delete this drop">
          <Trash2Icon />
        </Button>
      }
    >
      <div className="space-y-4">
        {!isDraft && !drop.original && (
          <p className="text-xs text-muted-foreground">
            {scheduled ? `Committed · goes out ${formatDropTime(drop.sendAt)}.` : `Committed · sent ${formatDropTime(drop.sendAt)}.`}
          </p>
        )}

        {/* ── Banner ── */}
        <Field
          label="Banner"
          help={
            drop.original
              ? "This drop's own: on its card in the member Drops window and above its vault (3:1 works best). Without one it uses the keystone's earlier vault banner, else its first photo or clip. Saves right away."
              : "This drop's own: on its card in the member Drops window and above its vault (3:1 works best). Without one it uses its first photo or clip. Saves right away."
          }
        >
          <MediaPicker slug={keystone.slug} media={drop.banner} onChange={setBanner} />
        </Field>

        {/* ── Details ── */}
        <div className="grid gap-4">
          <Field label="Name" help="Only here in the console. Members see the banner, no titles or dates.">
            <Input placeholder="e.g. Night two, the full set" value={title} maxLength={DROP_LIMITS.title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        </div>

        {/* ── Vault look ── */}
        <div className="grid gap-3 rounded-lg border p-3">
          <span className="text-sm font-medium">
            <HelpLabel help="How this drop's vault looks to members. Without a background it uses the claim screen's; a color alone gives a solid page. Saved with the drop.">Vault look</HelpLabel>
          </span>
          <Field label="Background" help="An image or looping clip behind this drop's vault.">
            <MediaPicker slug={keystone.slug} media={look.background} onChange={(m) => setLookField({ background: m })} />
          </Field>
          <StyleControls
            className="w-full max-w-sm"
            onReset={hasLook({ ...look, background: undefined }) ? () => setLook((l) => ({ background: l.background })) : undefined}
            groups={[
              {
                title: "Background",
                fields: [
                  { label: "Color", color: look.backgroundColor, standard: keystone.theme?.claim?.backgroundColor ?? "#E5E5E2", onColor: (c) => setLookField({ backgroundColor: c }) },
                  // How the image or clip shows; only with one.
                  ...(look.background
                    ? [
                        { label: "Opacity", value: look.opacity ?? 100, unit: "%", ...STYLE_LIMITS.opacity, onChange: (v: number) => setLookField({ opacity: v }) },
                        { label: "Saturation", value: look.saturation ?? 100, unit: "%", ...STYLE_LIMITS.saturation, onChange: (v: number) => setLookField({ saturation: v }) },
                        { label: "Darken", value: look.dim ?? 0, unit: "%", ...STYLE_LIMITS.dim, onChange: (v: number) => setLookField({ dim: v }) },
                      ]
                    : []),
                ],
              },
              { title: "Description", fields: [{ label: "Color", color: look.textColor, standard: "#161616", onColor: (c) => setLookField({ textColor: c }) }] },
            ]}
          />
        </div>

        {/* ── Items ── */}
        <div>
          <span className="text-sm font-medium">
            <HelpLabel
              help={`Photos, clips, audio notes and QR codes upload straight into this drop and appear in its gallery below. Photos up to ${GALLERY_LIMITS.image.bytes / (1024 * 1024)} MB, clips up to ${GALLERY_LIMITS.video.seconds} s, audio up to ${GALLERY_LIMITS.audio.seconds / 60} min. Stored privately.`}
            >
              Upload items
            </HelpLabel>
          </span>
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
            className={`mt-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-4 text-center transition-colors ${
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
          </div>

          {uploads.length > 0 && (
            <div className="mt-2 rounded-lg border">
              <ul className="divide-y" aria-label="Uploads">
                {uploads.map((r) => {
                  const { text, tone } = uploadLabel(r.status);
                  const progress = r.status.state === "uploading" ? r.status.progress : null;
                  return (
                    <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="flex size-4 shrink-0 items-center justify-center">
                        {r.status.state === "done" ? (
                          <CheckIcon className="size-4 text-emerald" />
                        ) : r.status.state === "failed" || r.status.state === "rejected" ? (
                          <XIcon className="size-4 text-rose" />
                        ) : (
                          <GlowBars size="sm" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="truncate">{r.file.name}</span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{fileSize(r.file.size)}</span>
                        </div>
                        {progress !== null && (
                          <div className="mt-1 h-1 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${r.file.name}`}>
                            <div className="h-full rounded-full bg-foreground transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
                          </div>
                        )}
                        <p className={`mt-0.5 text-xs ${tone}`} aria-live="polite">{text}</p>
                      </div>
                      {r.status.state === "failed" && (
                        <Button className="h-7 px-2.5" disabled={!!busy} onClick={() => retry([r])}>
                          Retry
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {uploadsSettled && (
                <div className="flex justify-end gap-2 border-t px-3 py-2">
                  {failedUploads.length > 1 && (
                    <Button className="h-7 px-2.5" disabled={!!busy} onClick={() => retry(failedUploads)}>
                      Retry all {failedUploads.length}
                    </Button>
                  )}
                  <Button className="h-7 px-2.5" disabled={!!busy} onClick={() => setUploads([])}>
                    Clear list
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="mt-2">
            {qr ? (
              <div className="space-y-3 rounded-lg border p-3">
                <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                  <Field label="QR link" help="What the code opens when it's scanned. A full link, starting with https://.">
                    <Input type="url" inputMode="url" placeholder="https://" value={qr.url} maxLength={QR_LIMITS.url} onChange={(e) => setQr((q) => q && { ...q, url: e.target.value })} />
                  </Field>
                  <Field label="Label" help="A short name for the card.">
                    <Input placeholder="e.g. Afterparty RSVP" value={qr.label} maxLength={QR_LIMITS.label} onChange={(e) => setQr((q) => q && { ...q, label: e.target.value })} />
                  </Field>
                </div>
                <QrFrontFields slug={keystone.slug} label={qr.label} url={qr.url} draft={qr.front} onChange={(front) => setQr((q) => q && { ...q, front })} />
                <div className="flex justify-end gap-2">
                  <Button onClick={() => setQr(null)}>Cancel</Button>
                  <Button variant="primary" busy={busy === "Adding QR code…"} disabled={!qr.url.trim()} onClick={addQr}>
                    Add QR code
                  </Button>
                </div>
              </div>
            ) : (
              <Button title="Adds a card members turn over to show a code, for a door, a form or a link." onClick={() => setQr({ url: "", label: "", front: qrFrontDraft() })}>
                <QrCodeIcon />
                Add a QR code
              </Button>
            )}
          </div>
        </div>

        {/* ── Gallery grid (from the Drops tab) ── */}
        {gallery}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Who gets it" help="Every holder includes members who claim later. Chosen members sends it only to the people you tick.">
            <ToggleGroup type="single" variant="outline" size="sm" value={audience} onValueChange={(v) => v && setAudience(v as "all" | "chosen")} className="w-full">
              <ToggleGroupItem value="all" className="flex-1">Every holder</ToggleGroupItem>
              <ToggleGroupItem value="chosen" className="flex-1">Chosen members</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Field label="When" help="Now, or on a date and time you pick, in your time zone. Members see it from then on.">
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
            {active.length} member{active.length === 1 ? "" : "s"} today.
          </p>
        ) : listed.length === 0 ? (
          <Notice tone="warn">No members yet. Chosen-member drops go to members listed under Chips.</Notice>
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
            <Button busy={busy === "Sending…"} disabled={!!busy || dirty} onClick={sendNow} title="Send it to members right away instead of waiting for its time.">
              Send now
            </Button>
          )}
          <Button variant={isDraft ? "ghost" : "primary"} title={isDraft ? "Keeps your work. Members still see nothing." : "Members see the changes as soon as they're saved."} busy={busy === "Saving…"} disabled={!!busy || !dirty || !!problem} onClick={save}>
            {isDraft ? "Save draft" : "Save changes"}
          </Button>
          {isDraft && (
            <Button variant="primary" title={timing === "later" ? "Publishes it. Members see it from the time you set." : "Publishes it. Members see it right away."} busy={busy === "Committing…"} disabled={!!busy || !!problem || items.length === 0} onClick={commit}>
              <SendIcon />
              {timing === "later" ? "Commit and schedule" : "Commit"}
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}

/** Any look setting set. */
function hasLook(l: VaultLook): boolean {
  return Object.values(l).some((v) => v !== undefined);
}

/** The same look, ignoring unset fields and standard values the server drops. */
function sameLook(a: VaultLook, b?: VaultLook): boolean {
  const norm = (l?: VaultLook) =>
    JSON.stringify({
      bg: l?.background?.src ?? null,
      bc: l?.backgroundColor ?? null,
      tc: l?.textColor ?? null,
      o: l?.background ? (l.opacity ?? 100) : null,
      s: l?.background ? (l.saturation ?? 100) : null,
      d: l?.background ? (l.dim ?? 0) : null,
    });
  return norm(a) === norm(b);
}
