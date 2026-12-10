import type { ReactNode } from "react";
import { parseRich, type RichNode } from "@/lib/richText";

/**
 * A QR card front's rich text, rendered from parsed nodes only (see
 * lib/richText): bold, italic, line breaks and http(s)/mailto links. Links
 * open in a new tab and don't turn the card over.
 */
export default function RichText({ source, className = "", style }: { source: string; className?: string; style?: React.CSSProperties }) {
  return <span className={className} style={style}>{render(parseRich(source))}</span>;
}

function render(nodes: RichNode[]): ReactNode[] {
  return nodes.map((n, i) => {
    if (typeof n === "string") return n;
    if ("br" in n) return <br key={i} />;
    if ("b" in n) return <strong key={i} className="font-semibold text-[var(--p-ink)]">{render(n.b)}</strong>;
    if ("i" in n) return <em key={i}>{render(n.i)}</em>;
    return (
      <a
        key={i}
        href={n.href}
        target="_blank"
        rel="noreferrer noopener"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="text-[var(--p-ink)] underline underline-offset-2"
      >
        {render(n.children)}
      </a>
    );
  });
}
