"use client";

import { useMemo, useState } from "react";
import { GALLERY_LIMITS, GALLERY_TYPES, KIND_LABEL, QR_LIMITS, canBeWide, formatDuration, uploadKind, type UploadedItem } from "@/lib/gallery";
import { galleryKind, type GalleryItem, type Keystone, type MemberDrop } from "@/lib/keystones";
import { useAuthedFetch } from "@/lib/useAccess";
import { PlateDrops, PlateVault, PlateViewer } from "@/components/nfc/plate";
import ArrangeGrid, { step, toggleWide } from "./ArrangeGrid";
import type { Detail } from "./AdminApp";
import PhonePreview from "./PhonePreview";
import { ArrowLeftIcon, ArrowRightIcon, Trash2Icon } from "lucide-react";
import { DropEditor, DropList } from "./DropEditor";
import QrFrontFields, { qrFrontDraft, qrFrontPayload, qrFrontProblem, type QrFrontDraft } from "./QrFrontFields";
import { consoleDrops, itemDrop } from "@/lib/drops";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button as UiButton } from "@/components/ui/button";
import { Button, Field, Notice, Panel, useAdminApi } from "./ui";
import { Input } from "@/components/ui/input";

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
  // The QR card whose label and front are being edited.
  const [editing, setEditing] = useState<{ src: string; url: string; label: string; front: QrFrontDraft } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const drops = useMemo(() => consoleDrops(keystone), [keystone]);
  /** The drop open in the editor (and marked New in the preview). */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = drops.find((d) => d.id === selectedId) ?? drops[0] ?? null;
  /** The phone: the member Drops window, or the selected drop's own vault. */
  const [screen, setScreen] = useState<"drops" | "drop">("drop");
  const saved = (exp: Keystone, select?: string) => {
    onChange({ keystone: exp });
    if (select) setSelectedId(select);
  };

  const keyOf = (g: { key?: string; src: string }) => g.key ?? g.src;
  /** The whole vault (for the preview), and the selected drop's own items: the grid shows only those. */
  const all = keystone.gallery;
  const items = useMemo(() => (selected ? all.filter((g) => itemDrop(g) === selected.id) : []), [all, selected]);
  const placeholders = items.length > 0 && items.every((g) => !g.cid && g.kind !== "qr");
  const counts = useMemo(() => {
    const c = { image: 0, video: 0, audio: 0, qr: 0 };
    for (const g of items) c[galleryKind(g)]++;
    return c;
  }, [items]);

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

  /** Change a QR card's label and front, and save it. */
  async function patchItem(src: string, change: { label?: string; text?: string; front?: object | null }) {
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

  /**
   * Save a new arrangement of the selected drop (order and full-width items) from the grid's drag
   * and drop or arrow buttons. Its items are rearranged within the places they already hold in the
   * vault, so other drops are untouched.
   */
  async function arrange(nextDrop: GalleryItem[]) {
    const mine = new Set(nextDrop.map(keyOf));
    let k = 0;
    const next = all.map((g) => (mine.has(keyOf(g)) ? nextDrop[k++] : g));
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
          <Button className="h-7 bg-black/60 px-2.5 text-white" onClick={() => setEditing({ src: keyOf(item), url: item.url ?? "", label: item.alt, front: qrFrontDraft(item) })}>
            Edit front
          </Button>
        )}
        <Button className="h-7 bg-black/60 px-2.5 text-white" onClick={() => setOpen(Math.max(0, previewItems.findIndex((g) => keyOf(g) === keyOf(item))))}>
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

  // The preview, as members see it. With two or more vaults (drafts only when selected): the Drops
  // window, or the selected drop's own vault. With one: the whole vault, the selected drop marked New.
  const memberDrops: MemberDrop[] = [
    ...drops.filter((d) => !d.original && (d.status !== "draft" || d.id === selected?.id)).sort((a, b) => b.sendAt.localeCompare(a.sendAt)),
    ...drops.filter((d) => d.original),
  ];
  const many = memberDrops.length > 1;
  const view = !many ? "vault" : screen === "drop" && selected ? "drop" : "drops";
  const previewItems = view === "drop" ? items : all;
  const newDrops = selected && !selected.original ? [selected.id] : [];

  const summary = (Object.entries(counts) as [keyof typeof counts, number][])
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${KIND_LABEL[k].replace(/^(?!QR)\w/, (c) => c.toLowerCase())}${n === 1 ? "" : "s"}`)
    .join(" · ");

  /** The selected drop's gallery grid, shown inside its editor after Upload items. */
  const gallery = selected && (
    <section aria-label="Gallery" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium">
          Gallery{" "}
          <span className="font-normal text-muted-foreground">
            · {items.length ? `${items.length} item${items.length === 1 ? "" : "s"}${summary ? ` · ${summary}` : ""}` : "no items yet"}
          </span>
        </span>
        {items.length > 1 && <span className="text-xs text-muted-foreground">Drag beside an item to pair it, or between rows for full width</span>}
      </div>
      {placeholders && <Notice tone="warn">These are placeholder photos. They&apos;ll be replaced by the first thing you add.</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">Nothing in this drop yet. Upload items above.</p>
      ) : (
        <ArrangeGrid key={selected.id} items={items} onArrange={arrange} controls={controls} />
      )}
      {editing && (
          <Panel title="QR card" className="border-dashed" action={<UiButton variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancel</UiButton>}>
            <div className="space-y-3">
              <Field label="Label">
                <Input

                  value={editing.label}
                  maxLength={QR_LIMITS.label}
                  onChange={(e) => setEditing((x) => x && { ...x, label: e.target.value })}
                />
              </Field>
              <QrFrontFields slug={keystone.slug} label={editing.label} url={editing.url} draft={editing.front} onChange={(front) => setEditing((x) => x && { ...x, front })} />
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  onClick={async () => {
                    const problem = qrFrontProblem(editing.front);
                    if (problem) return setError(problem);
                    if (await patchItem(editing.src, { label: editing.label, ...qrFrontPayload(editing.front) })) setEditing(null);
                  }}
                >
                  Save card
                </Button>
              </div>
            </div>
          </Panel>
        )}
    </section>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
      {/* ── Content ── */}
      <div className="min-w-0 space-y-4">
        <DropList keystone={keystone} drops={drops} selected={selected?.id ?? null} onSelect={setSelectedId} onSaved={saved} />

        {selected && (
          <DropEditor
            // A fresh form for each drop.
            key={`${keystone.slug}:${selected.id}`}
            keystone={keystone}
            drop={selected}
            members={detail.members}
            gallery={gallery}
            onSaved={saved}
            onDeleted={(exp) => {
              setSelectedId(null);
              onChange({ keystone: exp });
            }}
          />
        )}

      </div>

      {/* ── Live preview ── */}
      <div className="lg:sticky lg:top-20 lg:self-start">
        {many ? (
          <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(v) => v && setScreen(v as "drops" | "drop")} className="mb-3" aria-label="Member screen">
            <ToggleGroupItem value="drops">Drops window</ToggleGroupItem>
            <ToggleGroupItem value="drop" disabled={!selected}>
              This drop
            </ToggleGroupItem>
          </ToggleGroup>
        ) : (
          <p className="mb-3 text-xs text-muted-foreground">
            {selected && !selected.original ? "The vault with this drop, as members who get it will see it while it's new" : "Vault preview · tap an item"}
          </p>
        )}
        <PhonePreview>
          <div className="h-full overflow-y-auto">
            {view === "drops" ? (
              <PlateDrops
                keystone={keystone}
                drops={memberDrops}
                items={all}
                newDrops={newDrops}
                onOpen={(id) => {
                  setSelectedId(id);
                  setScreen("drop");
                }}
                contained
              />
            ) : (
              <PlateVault
                keystone={keystone}
                items={previewItems}
                drops={memberDrops}
                newDrops={view === "vault" ? newDrops : []}
                drop={view === "drop" ? selected ?? undefined : undefined}
                onAllDrops={view === "drop" ? () => setScreen("drops") : undefined}
                onOpen={setOpen}
                contained
              />
            )}
          </div>
          {open !== null && previewItems[open] && (
            <PlateViewer contained items={previewItems} index={open} onIndex={setOpen} onClose={() => setOpen(null)} logo={keystone.tokenImage} />
          )}
        </PhonePreview>
      </div>
    </div>
  );
}

