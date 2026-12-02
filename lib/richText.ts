/**
 * Rich text for QR card fronts. Client-safe.
 *
 * Operators write a small markdown subset: **bold**, *italic*,
 * [link text](https://…) and line breaks. It's stored as that source and
 * parsed into nodes here; the member screens render only these nodes (never
 * HTML), and links only when they're http(s) or mailto. Anything else shows
 * as the literal characters typed.
 */

export const RICH_LIMIT = 600;

export type RichNode =
  | string
  | { br: true }
  | { b: RichNode[] }
  | { i: RichNode[] }
  | { href: string; children: RichNode[] };

/** A link target members can open: http(s) or mailto, nothing that runs script. */
export function safeHref(value: string): string | null {
  try {
    const u = new URL(value);
    return ["https:", "http:", "mailto:"].includes(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Stored rich text: no control characters but newlines, at most two newlines in a row, trimmed, capped. */
export function cleanRichText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, RICH_LIMIT);
  return v || undefined;
}

const TOKEN = /\*\*([\s\S]+?)\*\*(?!\*)|\*([^*\n]+?)\*|\[([^\]\n]+)\]\(([^)\s]+)\)|\n/g;

/** Parse rich text into nodes. Links don't nest inside links. */
export function parseRich(source: string, inLink = false): RichNode[] {
  const out: RichNode[] = [];
  let last = 0;
  const push = (s: string) => {
    if (!s) return;
    const prev = out[out.length - 1];
    if (typeof prev === "string") out[out.length - 1] = prev + s;
    else out.push(s);
  };
  for (const m of source.matchAll(new RegExp(TOKEN))) {
    const at = m.index ?? 0;
    push(source.slice(last, at));
    last = at + m[0].length;
    if (m[0] === "\n") out.push({ br: true });
    else if (m[1] !== undefined) out.push({ b: parseRich(m[1], inLink) });
    else if (m[2] !== undefined) out.push({ i: parseRich(m[2], inLink) });
    else {
      const href = inLink ? null : safeHref(m[4]);
      if (href) out.push({ href, children: parseRich(m[3], true) });
      else push(m[0]);
    }
  }
  push(source.slice(last));
  return out;
}

/** The words alone (for labels and screen readers). */
export function richPlain(source: string): string {
  const flat = (nodes: RichNode[]): string =>
    nodes.map((n) => (typeof n === "string" ? n : "br" in n ? "\n" : "b" in n ? flat(n.b) : "i" in n ? flat(n.i) : flat(n.children))).join("");
  return flat(parseRich(source));
}
