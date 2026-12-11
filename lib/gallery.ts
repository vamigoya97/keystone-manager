import type { AudioCardStyle, GalleryItem, GalleryKind, QrCardStyle, QrFront } from "./keystones";
import { galleryKind } from "./keystones";
import { cleanRichText } from "./richText";
import { sanitizeMedia } from "./theme";

/**
 * What can go in a keystone's gallery (the vault) and how big it can be.
 * Client-safe: the Drops tab checks these before uploading and the
 * server checks them again.
 */
export const GALLERY_LIMITS = {
  image: { bytes: 25 * 1024 * 1024 },
  video: { bytes: 100 * 1024 * 1024, seconds: 60 },
  audio: { bytes: 25 * 1024 * 1024, seconds: 10 * 60 },
} as const;

export const GALLERY_TYPES: Record<"image" | "video" | "audio", string[]> = {
  image: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
  video: ["video/mp4", "video/webm", "video/quicktime"],
  audio: ["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav", "audio/webm", "audio/ogg"],
};

export const QR_LIMITS = { url: 500, label: 80, text: 240 };

/** A photo's, clip's or audio note's title, in characters. */
export const TITLE_LIMIT = 60;

/** Items an operator can stretch across both vault columns: every photo, clip and audio note (QR cards stay square). */
export function canBeWide(item: Pick<GalleryItem, "kind" | "width" | "height">): boolean {
  return galleryKind(item) !== "qr";
}

/** A title from a request: trimmed, one line, at most TITLE_LIMIT characters; empty → undefined. */
export function cleanTitle(value: unknown): string | undefined {
  const v = typeof value === "string" ? value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, TITLE_LIMIT) : "";
  return v || undefined;
}

/** The name members see: a QR card's label, or the title an operator gave; empty when there's none (never the file name). */
export function itemTitle(item: Pick<GalleryItem, "kind" | "alt" | "title">): string {
  return galleryKind(item) === "qr" ? item.alt : item.title ?? "";
}

/** A gallery item as it's sent to members: the file name replaced by the title (or nothing). */
export function memberItem(item: GalleryItem): GalleryItem {
  return galleryKind(item) === "qr" ? item : { ...item, alt: item.title ?? "" };
}

/** QR card front text: trimmed, at most QR_LIMITS.text characters, no control characters except newlines. */
export function cleanQrText(value: unknown): string | undefined {
  const v = typeof value === "string" ? value.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim().slice(0, QR_LIMITS.text) : "";
  return v || undefined;
}

/**
 * A QR card front from a request: `null` or missing → the label and plain text
 * (undefined); otherwise rich text or square media, or an error.
 */
export function cleanQrFront(value: unknown): QrFront | undefined | { error: string } {
  if (value === undefined || value === null) return undefined;
  const f = typeof value === "object" ? (value as Record<string, unknown>) : {};
  if (f.kind === "rich") {
    const rich = cleanRichText(f.rich);
    return rich ? { kind: "rich", rich } : { error: "Write the card's rich text, or pick plain text" };
  }
  if (f.kind === "media") {
    const media = sanitizeMedia(f.media);
    return media ? { kind: "media", media } : { error: "Upload an image or a short clip for the card's front" };
  }
  return { error: "A card front is rich text or an image or clip" };
}

/** A QR card front's text size range, % of standard. */
export const QR_TEXT_SIZE = { min: 80, max: 200, standard: 100 } as const;

/** A QR card's look from a request: `null` → standard (undefined); out-of-range sizes clamp, bad colors drop. */
export function cleanQrCard(value: unknown): QrCardStyle | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const v = value as Record<string, unknown>;
  const out: QrCardStyle = {};
  if (typeof v.textSize === "number" && Number.isFinite(v.textSize)) {
    const size = Math.min(QR_TEXT_SIZE.max, Math.max(QR_TEXT_SIZE.min, Math.round(v.textSize)));
    if (size !== QR_TEXT_SIZE.standard) out.textSize = size;
  }
  if (typeof v.background === "string" && /^#[0-9a-fA-F]{6}$/.test(v.background)) out.background = v.background.toUpperCase();
  return out.textSize || out.background ? out : undefined;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** An audio note's colors from a request: `null` or nothing valid → the vault's own (undefined); bad colors drop. */
export function cleanAudioCard(value: unknown): AudioCardStyle | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const v = value as Record<string, unknown>;
  const out: AudioCardStyle = {};
  for (const k of ["background", "accent", "text"] as const) {
    const c = v[k];
    if (typeof c === "string" && HEX.test(c)) out[k] = c.toUpperCase();
  }
  return out.background || out.accent || out.text ? out : undefined;
}

/** Whether a #RRGGBB color is dark enough for light text on it. */
export function isDarkColor(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4;
}

/** Which kind of upload a MIME type is, or null when it isn't allowed. */
export function uploadKind(type: string): "image" | "video" | "audio" | null {
  for (const kind of ["image", "video", "audio"] as const) if (GALLERY_TYPES[kind].includes(type)) return kind;
  return null;
}

/** A QR code's link: http(s) only, so a scan can't run script or open odd schemes. */
export function cleanQrUrl(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v || v.length > QR_LIMITS.url) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** 0:12, 4:05 */
export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds)) return "";
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const KIND_LABEL: Record<GalleryKind, string> = { image: "Photo", video: "Clip", audio: "Audio note", qr: "QR code" };

/** A file the browser uploaded straight to Pinata (see the Drops tab's uploadImages). */
export type UploadedItem = { cid?: string; id?: string; type?: string; name?: string; width?: number; height?: number; duration?: number };

/** A private vault item for an uploaded file, or null when the upload isn't a vault file. */
export function privateGalleryItem(it: UploadedItem): GalleryItem | null {
  const kind = it.type ? uploadKind(it.type) : null;
  if (!kind || !it.cid) return null;
  const audio = kind === "audio";
  return {
    kind,
    alt: (it.name || "").replace(/\.[^.]+$/, ""),
    width: audio ? 1 : it.width || 1200,
    height: audio ? 1 : it.height || 1200,
    ...(kind !== "image" && it.duration ? { duration: Math.round(it.duration * 10) / 10 } : {}),
    src: `private:${it.cid}`,
    cid: it.cid,
    private: true,
    pinataId: it.id,
  };
}
