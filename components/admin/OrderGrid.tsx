"use client";

import { HelpLabel } from "@/components/ui/tooltip";
import { useState } from "react";
import { ArrowDownAZIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpDownIcon, ArrowUpZAIcon, EyeIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { KIND_LABEL, TITLE_LIMIT, canBeWide, formatDuration } from "@/lib/gallery";
import { galleryKind, type AudioCardStyle, type GalleryItem } from "@/lib/keystones";
import { PLATE, PlateTile } from "@/components/nfc/plate";
import { moveTo, relayout, reverseOrder, sortByName } from "./ArrangeGrid";
import { Button } from "./ui";

const keyOf = (g: GalleryItem) => g.key ?? g.src;

/** An audio note's color pickers; the swatch shows a near-standard color until one is set. */
const AUDIO_COLORS: { key: keyof AudioCardStyle; label: string; fallback: string }[] = [
  { key: "background", label: "Background", fallback: "#262626" },
  { key: "accent", label: "Play & waveform", fallback: "#F2F2F0" },
  { key: "text", label: "Text", fallback: "#F2F2F0" },
];

/**
 * Putting a drop's items in order: every item as a numbered square, in the
 * order members see them (left to right, top to bottom).
 *
 * - drag an item (or a selection) anywhere: it goes in at the line, the rest shift
 * - click to select, Shift-click for a range, ⌘/Ctrl-click to add one;
 *   then Earlier / Later, To start / To end, or a position number
 * - sort by name (IMG_2 before IMG_10) or reverse the lot
 *
 * Rows follow the order: items pair up, full-width ones keep their own row.
 * A selected photo, clip or audio note also gets its title (what members see;
 * never the file name) and Full width; an audio note, its colors.
 */
export default function OrderGrid({
  items,
  onArrange,
  onPreview,
  onRemove,
  onEdit,
}: {
  items: GalleryItem[];
  onArrange: (next: GalleryItem[]) => void;
  onPreview?: (item: GalleryItem) => void;
  onRemove?: (item: GalleryItem) => void;
  /** Edit a QR card (link, label, front). */
  onEdit?: (item: GalleryItem) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string[] | null>(null);
  /** Insertion point while dragging: before the item at this index (items.length = the end). */
  const [line, setLine] = useState<number | null>(null);
  const [position, setPosition] = useState("");

  const keys = items.map(keyOf);
  const chosen = keys.filter((k) => selected.includes(k));
  const indexOf = (k: string) => keys.indexOf(k);

  function select(key: string, e: React.MouseEvent | React.KeyboardEvent) {
    if (e.shiftKey && anchor && keys.includes(anchor)) {
      const [a, b] = [indexOf(anchor), indexOf(key)].sort((x, y) => x - y);
      setSelected(keys.slice(a, b + 1));
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));
    } else {
      setSelected((s) => (s.length === 1 && s[0] === key ? [] : [key]));
    }
    setAnchor(key);
  }

  /** Put `moving` so it starts before the item now at `before` (an index into the full list). */
  function place(moving: string[], before: number) {
    const set = new Set(moving);
    // Count only the items that stay, since the moving ones come out first.
    const at = keys.slice(0, before).filter((k) => !set.has(k)).length;
    const next = moveTo(items, moving, at);
    if (next.map(keyOf).join() !== keys.join()) onArrange(next);
  }

  /** Earlier (-1) or later (+1) by one place, as a block. */
  function nudge(dir: -1 | 1) {
    if (!chosen.length) return;
    const first = indexOf(chosen[0]);
    const last = indexOf(chosen[chosen.length - 1]);
    if (dir < 0 && first > 0) place(chosen, first - 1);
    if (dir > 0 && last < keys.length - 1) place(chosen, last + 2);
  }

  function toPosition() {
    const n = Number(position);
    if (!chosen.length || !Number.isInteger(n) || n < 1) return;
    const set = new Set(chosen);
    const rest = keys.filter((k) => !set.has(k)).length;
    onArrange(moveTo(items, chosen, Math.min(n - 1, rest)));
    setPosition("");
  }

  /** Title for one item; empty clears it. */
  function setTitle(key: string, title: string) {
    onArrange(items.map((g) => (keyOf(g) === key ? { ...g, title: title.slice(0, TITLE_LIMIT) || undefined } : g)));
  }

  /** One audio note's colors; an empty one goes back to the vault's own. */
  function setAudio(key: string, change: Partial<AudioCardStyle>) {
    onArrange(
      items.map((g) => {
        if (keyOf(g) !== key) return g;
        const next = { ...g.audioCard, ...change };
        for (const k of Object.keys(next) as (keyof AudioCardStyle)[]) if (!next[k]) delete next[k];
        return { ...g, audioCard: Object.keys(next).length ? next : undefined };
      })
    );
  }

  /** Full width on or off for the selected items that can be (not QR cards); rows follow. */
  function setWide(on: boolean) {
    const set = new Set(chosen);
    onArrange(relayout(items.map((g) => (set.has(keyOf(g)) && canBeWide(g) ? { ...g, wide: on || undefined } : g))));
  }

  const one = chosen.length === 1 ? items[indexOf(chosen[0])] : undefined;
  const widenable = chosen.map((k) => items[indexOf(k)]).filter(canBeWide);
  const allWide = widenable.length > 0 && widenable.every((g) => g.wide);

  const end = () => {
    setDragging(null);
    setLine(null);
  };

  return (
    <div className="space-y-2">
      {/* Toolbar and selection details stay pinned under the console header while the
          grid scrolls, so long galleries can be edited item by item without scrolling back. */}
      <div className="sticky top-[57px] z-20 -mx-2 space-y-2 bg-card/90 px-2 py-2 backdrop-blur">
      {/* Toolbar: what's selected and where it can go, or sorting when nothing is. */}
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border bg-card px-2 py-1.5 text-xs">
        {chosen.length ? (
          <>
            <span className="mr-1 font-medium">{chosen.length} selected</span>
            <Button className="h-7 px-2" onClick={() => nudge(-1)} disabled={indexOf(chosen[0]) === 0} aria-label="Move selection earlier">
              <ArrowLeftIcon /> Earlier
            </Button>
            <Button className="h-7 px-2" onClick={() => nudge(1)} disabled={indexOf(chosen[chosen.length - 1]) === keys.length - 1} aria-label="Move selection later">
              Later <ArrowRightIcon />
            </Button>
            <Button className="h-7 px-2" onClick={() => onArrange(moveTo(items, chosen, 0))}>To start</Button>
            <Button className="h-7 px-2" onClick={() => onArrange(moveTo(items, chosen, keys.length))}>To end</Button>
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                toPosition();
              }}
            >
              <label className="text-muted-foreground" htmlFor="order-position">
                To #
              </label>
              <input
                id="order-position"
                inputMode="numeric"
                value={position}
                onChange={(e) => setPosition(e.target.value.replace(/\D/g, ""))}
                placeholder={String(indexOf(chosen[0]) + 1)}
                className="h-7 w-12 rounded-md border border-input bg-transparent px-1.5 text-center tabular-nums"
              />
              <Button type="submit" className="h-7 px-2" disabled={!position}>
                Move
              </Button>
            </form>
            <button type="button" className="ml-auto text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => setSelected([])}>
              Clear
            </button>
          </>
        ) : (
          <>
            <span className="mr-1 text-muted-foreground"><HelpLabel help="Drag items to reorder them, or click to select one or more and move, title or widen them.">Sort</HelpLabel></span>
            <Button className="h-7 px-2" onClick={() => onArrange(sortByName(items, 1))} title="By file name, with IMG_2 before IMG_10.">
              <ArrowDownAZIcon /> Name A–Z
            </Button>
            <Button className="h-7 px-2" onClick={() => onArrange(sortByName(items, -1))} title="By file name, last to first.">
              <ArrowUpZAIcon /> Name Z–A
            </Button>
            <Button className="h-7 px-2" onClick={() => onArrange(reverseOrder(items))} title="Flips the current order.">
              <ArrowUpDownIcon /> Reverse
            </Button>
          </>
        )}
      </div>

      {/* The selection's details: title (one item) and full width. */}
      {one && galleryKind(one) === "qr" && onEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-2 py-1.5 text-xs">
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">{one.alt}</span> <span className="text-muted-foreground">· {one.url}</span>
          </span>
          <Button className="h-7 px-2" onClick={() => onEdit(one)}>
            <PencilIcon /> Edit QR code
          </Button>
        </div>
      )}
      {chosen.length > 0 && (one ? galleryKind(one) !== "qr" : widenable.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-2 py-1.5 text-xs">
          {one && galleryKind(one) !== "qr" && (
            <label className="flex min-w-0 flex-1 items-center gap-2">
              <span className="shrink-0 font-medium"><HelpLabel help="Members see this name under the item. Leave it empty for none; they never see file names.">Title</HelpLabel></span>
              <input
                value={one.title ?? ""}
                maxLength={TITLE_LIMIT}
                onChange={(e) => setTitle(keyOf(one), e.target.value)}
                onClick={(e) => e.stopPropagation()}
                placeholder="None: members see no name"
                className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-sm"
              />
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {(one.title ?? "").length}/{TITLE_LIMIT}
              </span>
            </label>
          )}
          {widenable.length > 0 && (
            <label className="flex shrink-0 cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={allWide} onChange={(e) => setWide(e.target.checked)} className="size-3.5 accent-current" />
              <span className="font-medium"><HelpLabel help="Gives the item a row of its own.">Full width</HelpLabel></span>
            </label>
          )}
          {one && galleryKind(one) === "audio" && (
            <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5" role="group" aria-label="Audio note colors">
              <span className="font-medium"><HelpLabel help="This audio note's own colors. Standard uses the vault's.">Colors</HelpLabel></span>
              {AUDIO_COLORS.map(({ key, label, fallback }) => (
                <label key={key} className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="color"
                    value={(one.audioCard?.[key] ?? fallback).toLowerCase()}
                    onChange={(e) => setAudio(keyOf(one), { [key]: e.target.value.toUpperCase() })}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Audio note ${label.toLowerCase()} color`}
                    className="size-6 cursor-pointer rounded border border-input bg-transparent p-0.5"
                  />
                  <span className={one.audioCard?.[key] ? "" : "text-muted-foreground"}>{label}</span>
                </label>
              ))}
              {one.audioCard && (
                <button type="button" onClick={() => setAudio(keyOf(one), { background: undefined, accent: undefined, text: undefined })} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
                  Standard
                </button>
              )}
            </div>
          )}
          {one && <span className="w-full truncate text-muted-foreground" title={one.alt}>File: {one.alt}</span>}
        </div>
      )}
      </div>

      <ol
        className="grid grid-cols-4 gap-2 sm:grid-cols-5"
        style={PLATE}
        aria-label="Items in order"
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setLine(null);
        }}
      >
        {items.map((item, i) => {
          const key = keyOf(item);
          const kind = galleryKind(item);
          const isSelected = selected.includes(key);
          const isDragged = dragging?.includes(key);
          return (
            <li
              key={key}
              draggable
              tabIndex={0}
              aria-selected={isSelected}
              aria-label={`${i + 1}. ${item.alt}`}
              title={item.title ? `${item.title} (${item.alt})` : item.alt}
              onClick={(e) => select(key, e)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  select(key, e);
                }
              }}
              onDragStart={(e) => {
                const moving = isSelected ? chosen : [key];
                setDragging(moving);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", moving.join(","));
              }}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const box = e.currentTarget.getBoundingClientRect();
                const at = e.clientX - box.left > box.width / 2 ? i + 1 : i;
                if (at !== line) setLine(at);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging && line !== null) place(dragging, line);
                end();
              }}
              onDragEnd={end}
              className={`group relative aspect-square cursor-grab overflow-hidden rounded-md bg-muted outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring ${
                isSelected ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""
              } ${isDragged ? "opacity-40" : ""}`}
            >
              {/* The insertion line: before this item, or after the last one. */}
              {line === i && <span aria-hidden className="absolute inset-y-0 left-0 z-20 w-1 bg-primary" />}
              {line === items.length && i === items.length - 1 && <span aria-hidden className="absolute inset-y-0 right-0 z-20 w-1 bg-primary" />}
              <div className="pointer-events-none absolute inset-0 [&_img]:h-full [&_video]:h-full">
                <PlateTile item={item} />
              </div>
              <span className="pointer-events-none absolute left-1.5 top-1.5 z-10 min-w-5 rounded-full bg-black/70 px-1.5 text-center text-[11px] font-semibold tabular-nums leading-5 text-white">
                {i + 1}
              </span>
              {kind !== "qr" && item.title && (
                <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 truncate bg-gradient-to-t from-black/75 to-transparent px-1.5 pb-1 pt-4 text-[11px] font-medium text-white">
                  {item.title}
                </span>
              )}
              <span className={`pointer-events-none absolute right-1.5 z-10 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] text-white/85 empty:hidden ${kind !== "qr" && item.title ? "bottom-6" : "bottom-1.5"}`}>
                {kind === "image" ? "" : KIND_LABEL[kind]}
                {item.duration ? ` ${formatDuration(item.duration)}` : ""}
                {item.wide ? `${kind === "image" ? "" : " · "}Full width` : ""}
              </span>
              {(onPreview || onRemove || onEdit) && !dragging && (
                <div className="absolute right-1 top-1 z-10 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  {onEdit && kind === "qr" && (
                    <button
                      type="button"
                      className="grid size-6 place-items-center rounded-full bg-black/70 text-white hover:bg-black"
                      aria-label={`Edit ${item.alt}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit(item);
                      }}
                    >
                      <PencilIcon className="size-3.5" />
                    </button>
                  )}
                  {onPreview && (
                    <button
                      type="button"
                      className="grid size-6 place-items-center rounded-full bg-black/70 text-white hover:bg-black"
                      aria-label={`Preview ${item.alt}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onPreview(item);
                      }}
                    >
                      <EyeIcon className="size-3.5" />
                    </button>
                  )}
                  {onRemove && (
                    <button
                      type="button"
                      className="grid size-6 place-items-center rounded-full bg-black/70 text-white hover:bg-rose"
                      aria-label={`Remove ${item.alt}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected((s) => s.filter((k) => k !== key));
                        onRemove(item);
                      }}
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
