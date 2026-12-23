"use client";

import GlowBars from "@/components/GlowBars";
import { useRef, useState, type DragEvent } from "react";
import { UploadIcon, XIcon } from "lucide-react";
import { HelpLabel } from "@/components/ui/tooltip";
import type { useMediaUpload } from "./MediaPicker";

/** The phone frame: the same size for every member-screen preview in the console. */
export const PHONE_W = 252;
export const PHONE_H = 460;
export const PHONE = "relative h-[460px] w-[252px] overflow-hidden rounded-[28px] bg-[#0E0E0E] shadow-[0_0_0_6px_#262626,0_0_0_7px_rgba(255,255,255,0.12)] [font-family:var(--font-plate),system-ui,sans-serif]";

/**
 * A console card around a member-screen preview: title and save status, a
 * 252×460 phone with its caption and Save underneath, and the styling
 * controls in a column to the right of the phone (below it when the card is
 * too narrow). Used by the operator Appearance editors and the keystone
 * Customize tab.
 */
export function PhoneCard({ id, title, caption, help, status, statusTone, actions, controls, children }: { id: string; title: string; caption: string; /** What it is and what it takes, shown when hovering the title. */ help?: string; status: string; statusTone: string; actions: React.ReactNode; controls?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex w-fit shrink-0 flex-wrap items-stretch gap-x-5 gap-y-4 rounded-xl border bg-white/[0.03] p-4">
      {/* Save sits at the bottom, so cards stretched to a shared height line up. */}
      <div className="flex flex-col gap-4">
        <div className="flex w-[252px] items-baseline justify-between gap-3">
          <h3 className="text-[15px] font-semibold"><HelpLabel help={help}><span id={id}>{title}</span></HelpLabel></h3>
          <span role="status" className={`text-xs ${statusTone}`}>{status}</span>
        </div>
        <figure className="flex flex-col items-center gap-5 pt-1.5">
          <div className={PHONE}>{children}</div>
          <figcaption className="flex w-[252px] flex-col items-center gap-1.5 text-center">
            <span className="text-xs text-muted-foreground">{caption}</span>
          </figcaption>
        </figure>
        <div className="mt-auto flex w-[252px] gap-2">{actions}</div>
      </div>
      {/* Lines up with the top of the phone. */}
      {controls && <div className="max-h-[680px] self-start overflow-y-auto pr-1 sm:pt-[42px]">{controls}</div>}
    </section>
  );
}

/**
 * One slot on the preview: click to pick a file, drop one on it, or remove what's there.
 * An empty slot always shows its upload label; a filled one shows it on hover or focus.
 */
export function DropTarget({
  label,
  hasMedia,
  emptyHint,
  accept,
  upload,
  onRemove,
  className,
  hintClassName,
  removeClassName,
  style,
  children,
}: {
  label: string;
  hasMedia: boolean;
  /** Shown instead of "Upload <label>" while the slot is empty. */
  emptyHint?: string;
  accept: string;
  upload: ReturnType<typeof useMediaUpload>;
  onRemove: () => void;
  className: string;
  hintClassName: string;
  removeClassName: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) upload.upload(f);
  };
  return (
    <div
      className={`group/slot ${className}`}
      style={style}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragging(true); }}
      onDragLeave={(e) => { e.stopPropagation(); setDragging(false); }}
      onDrop={drop}
    >
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload.upload(f); }} />
      <button
        type="button"
        disabled={upload.busy}
        onClick={() => input.current?.click()}
        aria-label={`${hasMedia ? "Replace" : "Upload"} ${label}`}
        className={`relative block size-full cursor-pointer rounded-[inherit] outline-offset-[-2px] disabled:cursor-wait ${dragging ? "outline-2 outline-dashed outline-white" : "hover:outline-1 hover:outline-dashed hover:outline-white/70 focus-visible:outline-2 focus-visible:outline-white"}`}
      >
        {children}
        <span
          className={`pointer-events-none absolute flex items-center gap-1.5 whitespace-nowrap rounded-full bg-black/70 px-2.5 py-1 font-sans text-[11px] font-medium text-white transition-opacity ${hintClassName} ${upload.busy || dragging || !hasMedia ? "opacity-100" : "opacity-0 group-hover/slot:opacity-100 group-focus-within/slot:opacity-100"}`}
        >
          {upload.busy ? <GlowBars size="sm" decorative /> : <UploadIcon className="size-3" />}
          {upload.busy ? "Uploading…" : dragging ? `Drop for ${label}` : hasMedia ? `Replace ${label}` : emptyHint ?? `Upload ${label}`}
        </span>
      </button>
      {hasMedia && !upload.busy && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          className={`absolute z-10 flex size-6 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity focus-visible:opacity-100 group-hover/slot:opacity-100 ${removeClassName}`}
        >
          <XIcon className="size-3" />
        </button>
      )}
    </div>
  );
}

/** The two backdrops an item is previewed on: a dark page and the standard light one. */
const ITEM_BACKDROPS = [
  { bg: "#0E0E0E", ink: "rgba(255,255,255,0.55)", label: "On dark" },
  { bg: "#E5E5E2", ink: "rgba(22,22,22,0.55)", label: "On light" },
];

/**
 * A console card for one item's look (keystone artwork, drop cards, operator
 * logo): the item on a dark and a light page, the same on every page it
 * appears, with its controls to the right. Pages (background, layout) are
 * edited in PhoneCards.
 */
export function ItemCard({ id, title, caption, help, status, statusTone, actions, controls, direction = "row", item, children }: {
  id: string; title: string; caption: string; /** What it is and what it takes, shown when hovering the title. */ help?: string; status: string; statusTone: string; actions: React.ReactNode; controls?: React.ReactNode;
  /** The two previews side by side (row) or one above the other (column, for wide items). */
  direction?: "row" | "column";
  /** The item, drawn once per backdrop. */
  item: (dark: boolean) => React.ReactNode;
  /** Over the whole preview (e.g. an upload target). */
  children?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex w-fit shrink-0 flex-wrap items-stretch gap-x-5 gap-y-4 rounded-xl border bg-white/[0.03] p-4">
      <div className="flex flex-col gap-4">
        <div className="flex w-[252px] items-baseline justify-between gap-3">
          <h3 className="text-[15px] font-semibold"><HelpLabel help={help}><span id={id}>{title}</span></HelpLabel></h3>
          <span role="status" className={`text-xs ${statusTone}`}>{status}</span>
        </div>
        <figure className="flex flex-col items-center gap-5 pt-1.5">
          <div className={`relative flex h-[300px] w-[252px] overflow-hidden rounded-[20px] [font-family:var(--font-plate),system-ui,sans-serif] ${direction === "row" ? "flex-row" : "flex-col"}`}>
            {ITEM_BACKDROPS.map((b, i) => (
              <div key={b.label} className="relative flex flex-1 items-center justify-center p-4" style={{ background: b.bg }}>
                {item(i === 0)}
                <span className="pointer-events-none absolute bottom-2 left-0 right-0 text-center text-[10px]" style={{ color: b.ink }}>{b.label}</span>
              </div>
            ))}
            {children}
          </div>
          <figcaption className="flex w-[252px] flex-col items-center gap-1.5 text-center">
            <span className="text-xs text-muted-foreground">{caption}</span>
          </figcaption>
        </figure>
        <div className="mt-auto flex w-[252px] gap-2">{actions}</div>
      </div>
      {controls && <div className="max-h-[680px] self-start overflow-y-auto pr-1 sm:pt-[42px]">{controls}</div>}
    </section>
  );
}
