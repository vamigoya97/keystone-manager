"use client";

import { HelpLabel } from "@/components/ui/tooltip";
import { useRef } from "react";
import { BoldIcon, ItalicIcon, LinkIcon } from "lucide-react";
import { QR_LIMITS, QR_TEXT_SIZE } from "@/lib/gallery";
import type { GalleryItem, QrCardStyle, QrFront, ThemeMedia } from "@/lib/keystones";
import { Slider } from "@/components/ui/slider";
import { RICH_LIMIT, safeHref } from "@/lib/richText";
import { ON_DARK, PLATE, QrCard } from "@/components/nfc/plate";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Textarea } from "@/components/ui/textarea";
import MediaPicker from "./MediaPicker";
import { Button, Field } from "./ui";

/** A QR card's front while an operator edits it. `kind` "text" is the label and plain text cards always had. */
export type QrFrontDraft = { kind: "text" | "rich" | "media"; text: string; rich: string; media?: ThemeMedia; card: QrCardStyle };

export const qrFrontDraft = (item?: Pick<GalleryItem, "text" | "front" | "qrCard">): QrFrontDraft => ({
  kind: item?.front?.kind ?? "text",
  text: item?.text ?? "",
  rich: item?.front?.kind === "rich" ? item.front.rich : "",
  media: item?.front?.kind === "media" ? item.front.media : undefined,
  card: { ...item?.qrCard },
});

/** What the images and drops APIs take: `text` stays as it was, `front` null means plain text, `qrCard` null the standard look. */
export function qrFrontPayload(d: QrFrontDraft): { text: string; front: QrFront | null; qrCard: QrCardStyle | null } {
  const front: QrFront | null = d.kind === "rich" ? { kind: "rich", rich: d.rich } : d.kind === "media" && d.media ? { kind: "media", media: d.media } : null;
  return { text: d.text, front, qrCard: d.card.textSize || d.card.background ? d.card : null };
}

/** Why the draft can't be saved yet, if it can't. */
export function qrFrontProblem(d: QrFrontDraft): string | null {
  if (d.kind === "rich" && !d.rich.trim()) return "Write the card's text";
  if (d.kind === "media" && !d.media) return "Upload an image or clip";
  return null;
}

/**
 * The front of a QR card in the console: plain text, rich text (bold, italic,
 * links, line breaks) or a square image or short looping clip, with a live
 * preview of the card that turns over to its code like the member vault.
 */
export default function QrFrontFields({
  slug,
  label,
  url,
  draft,
  onChange,
}: {
  slug: string;
  label: string;
  url: string;
  draft: QrFrontDraft;
  onChange: (d: QrFrontDraft) => void;
}) {
  const rich = useRef<HTMLTextAreaElement>(null);
  const set = (change: Partial<QrFrontDraft>) => onChange({ ...draft, ...change });

  /** Wrap the selection in markup (or insert it with placeholder text). */
  function wrap(before: string, after: string, placeholder: string) {
    const el = rich.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const inner = value.slice(a, b) || placeholder;
    const next = (value.slice(0, a) + before + inner + after + value.slice(b)).slice(0, RICH_LIMIT);
    set({ rich: next });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + inner.length);
    });
  }

  function link() {
    const href = window.prompt("Link (https://…)", "https://");
    if (!href) return;
    if (!safeHref(href.trim())) return window.alert("Use a full https:// or mailto: link");
    wrap("[", `](${href.trim()})`, "link text");
  }

  const preview: GalleryItem = {
    kind: "qr",
    src: "qr:preview",
    url: url.trim() || "https://example.com",
    alt: label.trim() || "QR code",
    width: 1,
    height: 1,
    ...(draft.text.trim() ? { text: draft.text.trim() } : {}),
    ...(qrFrontPayload(draft).front ? { front: qrFrontPayload(draft).front! } : {}),
    ...(qrFrontPayload(draft).qrCard ? { qrCard: qrFrontPayload(draft).qrCard! } : {}),
  };
  /** One look setting; undefined (or the standard size) clears it. */
  const setCard = (patch: QrCardStyle) => {
    const card = { ...draft.card, ...patch };
    if (!card.textSize || card.textSize === QR_TEXT_SIZE.standard) delete card.textSize;
    if (!card.background) delete card.background;
    set({ card });
  };
  const size = draft.card.textSize ?? QR_TEXT_SIZE.standard;

  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_168px]">
      <div className="min-w-0 space-y-3">
        <Field label="Card front" help="What members see before they turn the card over to the code.">
          <ToggleGroup type="single" variant="outline" size="sm" value={draft.kind} onValueChange={(v) => v && set({ kind: v as QrFrontDraft["kind"] })} className="w-full">
            <ToggleGroupItem value="text" className="flex-1">Plain text</ToggleGroupItem>
            <ToggleGroupItem value="rich" className="flex-1">Rich text</ToggleGroupItem>
            <ToggleGroupItem value="media" className="flex-1">Image or clip</ToggleGroupItem>
          </ToggleGroup>
        </Field>
        {draft.kind === "text" && (
          <Field label="Front text" help={`Optional, up to ${QR_LIMITS.text} characters. Holders tap the card to turn it over to the code.`}>
            <Textarea
              className="h-20 resize-none py-2"
              placeholder="e.g. Show this at the door on night two for early entry."
              value={draft.text}
              maxLength={QR_LIMITS.text}
              onChange={(e) => set({ text: e.target.value })}
            />
          </Field>
        )}
        {draft.kind === "rich" && (
          <Field label="Front text" help={`Up to ${RICH_LIMIT} characters. **bold**, *italic*, [link](https://…); Enter for a new line.`}>
            <div className="space-y-1.5">
              <div className="flex gap-1">
                <Button className="h-7 px-2" aria-label="Bold" title="Bold" onClick={() => wrap("**", "**", "bold")}>
                  <BoldIcon />
                </Button>
                <Button className="h-7 px-2" aria-label="Italic" title="Italic" onClick={() => wrap("*", "*", "italic")}>
                  <ItalicIcon />
                </Button>
                <Button className="h-7 px-2" aria-label="Link" title="Link" onClick={link}>
                  <LinkIcon />
                </Button>
              </div>
              <Textarea
                ref={rich}
                className="h-28 resize-none py-2 font-mono text-[13px]"
                placeholder={"**Night two, early entry**\nShow this at the door before *9 pm*.\n[See the line-up](https://example.com)"}
                value={draft.rich}
                maxLength={RICH_LIMIT}
                onChange={(e) => set({ rich: e.target.value })}
              />
            </div>
          </Field>
        )}
        {draft.kind === "media" && (
          <Field label="Front media" help="Shown square, cropped from the centre. Clips play muted on loop; members who ask for less motion see the first frame.">
            <MediaPicker slug={slug} media={draft.media} onChange={(m) => set({ media: m })} />
          </Field>
        )}
        {draft.kind !== "media" && (
          <div className="grid gap-2 rounded-lg border p-3 text-xs">
            <div className="grid gap-0.5">
              <div className="flex items-center justify-between">
                <span className="font-medium">Text size</span>
                <span className="tabular-nums text-muted-foreground">{size === QR_TEXT_SIZE.standard ? "Standard" : `${size}%`}</span>
              </div>
              <Slider className="py-2" min={QR_TEXT_SIZE.min} max={QR_TEXT_SIZE.max} step={5} value={[size]} onValueChange={([v]) => setCard({ textSize: v })} aria-label="Card text size" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium"><HelpLabel help="Text turns light on dark backgrounds. The code side stays black on white so it always scans.">Background</HelpLabel></span>
              <span className="flex items-center gap-2">
                {draft.card.background && (
                  <button type="button" onClick={() => setCard({ background: undefined })} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
                    Standard
                  </button>
                )}
                <span className="font-mono tabular-nums text-muted-foreground">{draft.card.background ?? "Standard"}</span>
                <input
                  type="color"
                  value={(draft.card.background ?? "#262626").toLowerCase()}
                  onChange={(e) => setCard({ background: e.target.value.toUpperCase() })}
                  aria-label="Card background color"
                  className="size-6 cursor-pointer rounded border border-input bg-transparent p-0.5"
                />
              </span>
            </div>
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground"><HelpLabel help="Tap the card to turn it over.">Preview</HelpLabel></span>
        <div
          style={{ ...PLATE, ...ON_DARK }}
          className="overflow-hidden rounded-lg bg-[#0E0E0E] text-[var(--p-ink)] [font-family:var(--font-plate),system-ui,sans-serif] antialiased"
        >
          <QrCard key={`${draft.kind}:${draft.media?.src ?? ""}`} item={preview} className="aspect-square w-full" />
        </div>
      </div>
    </div>
  );
}
