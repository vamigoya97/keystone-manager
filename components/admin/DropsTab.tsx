"use client";

import { useMemo, useState } from "react";
import { GALLERY_LIMITS, GALLERY_TYPES, KIND_LABEL, QR_LIMITS, canBeWide, formatDuration, uploadKind, type UploadedItem } from "@/lib/gallery";
import { galleryKind, type GalleryItem, type Keystone, type MemberDrop, type ThemeMedia } from "@/lib/keystones";
import { useAuthedFetch } from "@/lib/useAccess";
import { PlateVault, PlateViewer } from "@/components/nfc/plate";
import ArrangeGrid, { step, toggleWide } from "./ArrangeGrid";
import type { Detail } from "./AdminApp";
import MediaPicker from "./MediaPicker";
import PhonePreview from "./PhonePreview";
import { ArrowLeftIcon, ArrowRightIcon, Trash2Icon } from "lucide-react";
import { DropEditor, DropList } from "./DropEditor";
import { consoleDrops } from "@/lib/drops";
import { Button as UiButton } from "@/components/ui/button";
import { Button, Field, Notice, Panel, useAdminApi } from "./ui";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export type Measured = { width: number; height: number; duration?: number };

/** Read pixel size (and length for clips and audio) in the browser so the vault can lay out without reflow. */
export async function measure(file: File): Promise<Measured> {
  const kind = uploadKind(file.type);
  if (kind === "video" || kind === "audio") {
    return new Promise((resolve) => {
      const el = document.createElement(kind);
      el.preload = "metadata";
      el.onloadedmetadata = () => {
        URL.revokeObjectURL(el.src);
        const duration = Number.isFinite(el.duration) ? el.duration : 0;
        const v = el as HTMLVideoElement;
        resolve(kind === "video" ? { width: v.videoWidth || 1080, height: v.videoHeight || 1920, duration } : { width: 1, height: 1, duration });
      };
      el.onerror = () => resolve({ width: 1080, height: 1080 });
      el.src = URL.createObjectURL(file);
    });
  }
  try {
    const bmp = await createImageBitmap(file);
    const size = { width: bmp.width, height: bmp.height };
    bmp.close();
    return size;
  } catch {
    return { width: 1200, height: 1200 };
  }
}

/**
 * Uploads each file straight to Pinata via a signed URL (Vercel caps a
 * Function's request body at 4.5 MB, far under what photos, clips, audio
 * notes and looping artwork allow). Returns what the save calls take as `items`.
 */
export async function uploadFiles(
  authedFetch: ReturnType<typeof useAuthedFetch>,
  slug: string,
  files: File[],
  target: "gallery" | "token",
  sizes?: Measured[]
): Promise<UploadedItem[]> {
  const sz = sizes ?? (await Promise.all(files.map(measure)));
  return Promise.all(
    files.map(async (file, i) => {
      const signRes = await authedFetch(`/api/admin/keystones/${slug}/images/sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, type: file.type, size: file.size, duration: sz[i]?.duration, target }),
      });
      const signData = await signRes.json().catch(() => ({}));
      if (!signRes.ok) throw new Error(signData.error || "Upload failed");

      const form = new FormData();
      form.append("file", file);
      form.append("network", signData.network);
      const up = await fetch(signData.url, { method: "POST", body: form });
      const upData = await up.json().catch(() => ({}));
      if (!up.ok || !upData?.data?.cid) throw new Error("Upload failed");

      return { cid: upData.data.cid, id: upData.data.id, type: file.type, name: file.name, width: sz[i]?.width, height: sz[i]?.height, duration: sz[i]?.duration };
    })
  );
}

/** Uploads files (see uploadFiles), then saves them to the vault or as token artwork. */
export async function uploadImages(
  authedFetch: ReturnType<typeof useAuthedFetch>,
  slug: string,
  files: File[],
  target: "gallery" | "token",
  sizes?: Measured[]
): Promise<Keystone> {
  const items = await uploadFiles(authedFetch, slug, files, target, sizes);
  const res = await authedFetch(`/api/admin/keystones/${slug}/images`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target, items }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Upload failed");
  return data as Keystone;
}

export const ACCEPT = [...GALLERY_TYPES.image, ...GALLERY_TYPES.video, ...GALLERY_TYPES.audio].join(",");
const MB = 1024 * 1024;

/** Why a file can't go in the gallery, or null when it can. */
export function rejection(file: File, size: Measured): string | null {
  const kind = uploadKind(file.type);
  if (!kind) return `${file.name}: use JPG, PNG, WebP, GIF, MP4, WebM, MOV, MP3, M4A, WAV or OGG`;
  const limit = GALLERY_LIMITS[kind];
  if (file.size > limit.bytes) return `${file.name} is over ${limit.bytes / MB} MB`;
  if ("seconds" in limit && (size.duration ?? 0) > limit.seconds + 0.5) {
    return `${file.name} is ${formatDuration(size.duration)} long; ${kind === "video" ? "clips" : "audio notes"} can be up to ${formatDuration(limit.seconds)}`;
  }
  return null;
}

/**
 * The keystone's vault: photos, short clips, audio notes and QR codes, all
 * private to holders, organised as drops (the console's Drops tab). Every
 * addition is a drop: started as a draft, committed for every holder or
 * chosen members, now or scheduled, and editable after (see DropEditor). The
 * vault's items from before drops are the "Original set". All items are
 * arranged together below. A live phone preview on the right shows the vault
 * as members see it, with the selected drop marked New; tap an item there to
 * open the viewer.
 */
export default function DropsTab({
  detail,
  onChange,
}: {
  detail: Detail;
  onChange: (next?: Partial<Detail>) => void;
}) {
  const { keystone } = detail;
  const api = useAdminApi();
  const authedFetch = useAuthedFetch();
  const [error, setError] = useState<string | null>(null);
  // The QR card whose front text is being edited.
  const [editing, setEditing] = useState<{ src: string; label: string; text: string } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const drops = useMemo(() => consoleDrops(keystone), [keystone]);
  /** The drop open in the editor (and marked New in the preview). */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = drops.find((d) => d.id === selectedId) ?? drops[0] ?? null;
  const saved = (exp: Keystone, select?: string) => {
    onChange({ keystone: exp });
    if (select) setSelectedId(select);
  };
  const [savingBanner, setSavingBanner] = useState(false);

  const items = keystone.gallery;
  const placeholders = items.length > 0 && items.every((g) => !g.cid && g.kind !== "qr");
  const counts = useMemo(() => {
    const c = { image: 0, video: 0, audio: 0, qr: 0 };
    for (const g of items) c[galleryKind(g)]++;
    return c;
  }, [items]);

  const keyOf = (g: { key?: string; src: string }) => g.key ?? g.src;

  /** Saves right away; the rest of the theme (Customize tab) is left as saved. */
  async function setBanner(m: ThemeMedia | undefined) {
    setError(null);
    setSavingBanner(true);
    try {
      const theme = { ...keystone.theme, gallery: m ? { banner: m } : undefined };
      const exp = await api<Keystone>(`/api/admin/keystones/${keystone.slug}`, { method: "PATCH", json: { theme } });
      onChange({ keystone: { ...exp, gallery: keystone.gallery } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSavingBanner(false);
    }
  }

  async function remove(src: string) {
    setOpen(null);
    try {
      const exp = await api<Keystone>(`/api/admin/keystones/${keystone.slug}/images`, {
        method: "DELETE",
        json: { src },
      });
      onChange({ keystone: exp });
    } catch (e: any) {
      setError(e.message);
    }
  }

  /** Change a QR card's label and front text, and save it. */
  async function patchItem(src: string, change: { label?: string; text?: string }) {
    setError(null);
    try {
      const exp = await api<Keystone>(`/api/admin/keystones/${keystone.slug}/images`, { method: "PATCH", json: { src, ...change } });
      onChange({ keystone: exp });
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    }
  }

  /** Save a new arrangement (order and full-width items) from the grid's drag and drop or arrow buttons. */
  async function arrange(next: GalleryItem[]) {
    onChange({ keystone: { ...keystone, gallery: next } });
    try {
      await api(`/api/admin/keystones/${keystone.slug}/images`, {
        method: "PUT",
        json: { order: next.map(keyOf), wide: next.filter((g) => g.wide).map(keyOf), rows: next.filter((g) => g.sameRow).map(keyOf) },
      });
    } catch (e: any) {
      setError(e.message);
      onChange();
    }
  }

  /** Arrow buttons and the width switch: rearrange, then save. */
  const rearrange = (next: GalleryItem[] | null) => next && arrange(next);

  /** Hover controls on each tile in the grid. */
  function controls(i: number) {
    const item = items[i];
    const kind = galleryKind(item);
    return (
      <>
        <Button className="h-7 bg-black/60 px-2 text-white" disabled={i === 0} onClick={() => rearrange(step(items, keyOf(item), -1))} aria-label="Move earlier">
          <ArrowLeftIcon />
        </Button>
        {canBeWide(item) && (
          <Button
            className="h-7 bg-black/60 px-2.5 text-white"
            aria-pressed={!!item.wide}
            title={item.wide ? "Back to half width" : "Span the vault's full width"}
            onClick={() => rearrange(toggleWide(items, keyOf(item)))}
          >
            {item.wide ? "Half width" : "Full width"}
          </Button>
        )}
        {kind === "qr" && (
          <Button className="h-7 bg-black/60 px-2.5 text-white" onClick={() => setEditing({ src: keyOf(item), label: item.alt, text: item.text ?? "" })}>
            Edit text
          </Button>
        )}
        <Button className="h-7 bg-black/60 px-2.5 text-white" onClick={() => setOpen(i)}>
          Preview
        </Button>
        <Button variant="danger" className="h-7 bg-black/60 px-2 text-white" onClick={() => remove(keyOf(item))} aria-label={`Remove ${item.alt}`}>
          <Trash2Icon />
        </Button>
        <Button className="h-7 bg-black/60 px-2 text-white" disabled={i === items.length - 1} onClick={() => rearrange(step(items, keyOf(item), 1))} aria-label="Move later">
          <ArrowRightIcon />
        </Button>
      </>
    );
  }

  // The preview: the whole vault, with the selected drop at the top marked New (not the original set).
  const previewItems = items;
  const previewDrops: MemberDrop[] = drops.filter((d) => !d.original);
  const newDrops = selected && !selected.original ? [selected.id] : [];

  const summary = (Object.entries(counts) as [keyof typeof counts, number][])
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${KIND_LABEL[k].toLowerCase()}${n === 1 ? "" : "s"}`)
    .join(" · ");

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
      {/* ── Content ── */}
      <div className="min-w-0 space-y-4">
        <Panel title="Banner">
          <Field
            label="Above the vault"
            hint={savingBanner ? "Saving…" : "Wide image or short looping video (3:1 works best). Saves right away; shows in the preview."}
          >
            <MediaPicker slug={keystone.slug} media={keystone.theme?.gallery?.banner} onChange={setBanner} />
          </Field>
        </Panel>

        <DropList keystone={keystone} drops={drops} selected={selected?.id ?? null} onSelect={setSelectedId} onSaved={saved} />

        {selected && (
          <DropEditor
            // A fresh form for each drop.
            key={`${keystone.slug}:${selected.id}`}
            keystone={keystone}
            drop={selected}
            members={detail.members}
            onSaved={saved}
            onDeleted={(exp) => {
              setSelectedId(null);
              onChange({ keystone: exp });
            }}
          />
        )}

        {editing && (
          <Panel title="QR card text" action={<UiButton variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancel</UiButton>}>
            <div className="space-y-3">
              <Field label="Label">
                <Input

                  value={editing.label}
                  maxLength={QR_LIMITS.label}
                  onChange={(e) => setEditing((x) => x && { ...x, label: e.target.value })}
                />
              </Field>
              <Field label="Front text" hint={`Up to ${QR_LIMITS.text} characters; leave empty for the label only`}>
                <Textarea
                  className="h-20 resize-none py-2"
                  value={editing.text}
                  maxLength={QR_LIMITS.text}
                  onChange={(e) => setEditing((x) => x && { ...x, text: e.target.value })}
                />
              </Field>
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  onClick={async () => {
                    if (await patchItem(editing.src, { label: editing.label, text: editing.text })) setEditing(null);
                  }}
                >
                  Save text
                </Button>
              </div>
            </div>
          </Panel>
        )}

        {error && <Notice tone="bad">{error}</Notice>}
        {placeholders && <Notice tone="warn">These are placeholder photos. They&apos;ll be replaced by the first thing you add.</Notice>}

        <Panel
          title={items.length ? `${items.length} items${summary ? ` · ${summary}` : ""}` : "Vault"}
          action={
            items.length > 1 ? (
              <span className="text-xs text-muted-foreground">Drag beside an item to pair it, or between rows for full width</span>
            ) : undefined
          }
        >
          {items.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing in the vault yet.</p>
          ) : (
            <ArrangeGrid items={items} onArrange={arrange} controls={controls} />
          )}
        </Panel>
      </div>

      {/* ── Live preview ── */}
      <div className="lg:sticky lg:top-20 lg:self-start">
        <p className="mb-3 text-xs text-muted-foreground">
          {selected && !selected.original ? "The selected drop, as members who get it will see it while it's new" : "Vault preview · tap an item"}
        </p>
        <PhonePreview>
          <div className="h-full overflow-y-auto">
            <PlateVault keystone={keystone} items={previewItems} drops={previewDrops} newDrops={newDrops} onOpen={setOpen} contained />
          </div>
          {open !== null && previewItems[open] && (
            <PlateViewer contained items={previewItems} index={open} onIndex={setOpen} onClose={() => setOpen(null)} logo={keystone.tokenImage} />
          )}
        </PhonePreview>
      </div>
    </div>
  );
}

