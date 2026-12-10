"use client";

import { useState } from "react";
import { ArrowDownAZIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpDownIcon, ArrowUpZAIcon, EyeIcon, Trash2Icon } from "lucide-react";
import { KIND_LABEL, formatDuration } from "@/lib/gallery";
import { galleryKind, type GalleryItem } from "@/lib/keystones";
import { PLATE, PlateTile } from "@/components/nfc/plate";
import { moveTo, reverseOrder, sortByName } from "./ArrangeGrid";
import { Button } from "./ui";

const keyOf = (g: GalleryItem) => g.key ?? g.src;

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
 */
export default function OrderGrid({
  items,
  onArrange,
  onPreview,
  onRemove,
}: {
  items: GalleryItem[];
  onArrange: (next: GalleryItem[]) => void;
  onPreview?: (item: GalleryItem) => void;
  onRemove?: (item: GalleryItem) => void;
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

  const end = () => {
    setDragging(null);
    setLine(null);
  };

  return (
    <div className="space-y-2">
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
            <span className="mr-1 text-muted-foreground">Drag to reorder, or click to select. Sort:</span>
            <Button className="h-7 px-2" onClick={() => onArrange(sortByName(items, 1))} title="By file name, IMG_2 before IMG_10">
              <ArrowDownAZIcon /> Name A–Z
            </Button>
            <Button className="h-7 px-2" onClick={() => onArrange(sortByName(items, -1))}>
              <ArrowUpZAIcon /> Name Z–A
            </Button>
            <Button className="h-7 px-2" onClick={() => onArrange(reverseOrder(items))}>
              <ArrowUpDownIcon /> Reverse
            </Button>
          </>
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
              title={item.alt}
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
              <span className="pointer-events-none absolute bottom-1.5 right-1.5 z-10 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] text-white/85">
                {kind === "image" ? "" : KIND_LABEL[kind]}
                {item.duration ? ` ${formatDuration(item.duration)}` : ""}
                {item.wide ? `${kind === "image" ? "" : " · "}Full width` : ""}
              </span>
              {(onPreview || onRemove) && !dragging && (
                <div className="absolute right-1 top-1 z-10 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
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
