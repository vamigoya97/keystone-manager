"use client";

import { useCallback, useState } from "react";
import { OperatorConsole, type Detail } from "@/components/admin/AdminApp";
import { AdminApiOverride, ConsoleRoot, type AdminApi } from "@/components/admin/ui";

export type LabConsoleData = {
  overview: Record<string, unknown> & { keystones: { slug: string }[] };
  details: Record<string, Detail>;
};

/**
 * The real operator console, answered from a snapshot instead of the server:
 * reads come from `data`, and anything that would save is refused with a
 * notice, so nothing here can change real keystones.
 */
export default function LabConsole({ data }: { data: LabConsoleData }) {
  const [refused, setRefused] = useState<string | null>(null);

  // Lab-only chip links per keystone, kept for the visit.
  const [labLinks] = useState<Record<string, { links: { chipId: string; url: string; createdAt: string; setAt?: string }[]; runs: { prefix: string; start: number; count: number; baseUrl: string; createdAt: string }[] }>>({});
  const api = useCallback<AdminApi>(
    async <T,>(path: string, init: RequestInit & { json?: unknown } = {}) => {
      const method = (init.method ?? "GET").toUpperCase();
      if (method === "GET") {
        if (path === "/api/admin/overview") return structuredClone(data.overview) as T;
        const slug = path.match(/^\/api\/admin\/keystones\/([^/?]+)$/)?.[1];
        if (slug && data.details[slug]) return structuredClone(data.details[slug]) as T;
      }
      // Contacts come from Privy, which the lab doesn't call: made-up numbers and emails (555-01xx is reserved for fiction).
      const people = method === "GET" && path.match(/^\/api\/admin\/keystones\/([^/?]+)\/members$/)?.[1];
      if (people && data.details[people]) {
        return { contacts: Object.fromEntries(data.details[people].members.map((m, i) => [m.address, { phone: i % 3 !== 1 ? `+1555555${String(100 + (i % 100)).padStart(4, "0")}` : undefined, email: i % 3 ? `member${i + 1}@example.com` : undefined }])), failed: 0 } as T;
      }
      // Chip links: sample links (the members' chips plus a few still to align), and Add links, Mark as set and Delete in memory. Nothing is signed or saved.
      const chips = path.match(/^\/api\/admin\/keystones\/([^/?]+)\/chips$/)?.[1];
      if (chips && data.details[chips]) {
        const detail = data.details[chips];
        const lab = (labLinks[chips] ??= (() => {
          const ids = detail.members.map((m) => m.chipId).filter((id) => !id.startsWith("unlinked:"));
          const n = ids.length;
          for (let i = 1; i <= 6; i++) ids.push(`LAB-${String(n + i).padStart(4, "0")}`);
          const createdAt = new Date().toISOString();
          return { links: ids.map((chipId, i) => ({ chipId, url: `${location.origin}/x/${chips}/tap?c=${chipId}&s=lab`, createdAt, setAt: i < n + 2 ? createdAt : undefined })), runs: [{ prefix: "LAB-", start: n + 1, count: 6, baseUrl: location.origin, createdAt }] };
        })());
        if (method === "POST") {
          const { prefix = "", start = 1, count = 1, baseUrl = location.origin } = (init.json ?? {}) as { prefix?: string; start?: number; count?: number; baseUrl?: string };
          const have = new Set(lab.links.map((l) => l.chipId));
          const createdAt = new Date().toISOString();
          const fresh = Array.from({ length: count }, (_, i) => `${prefix}${String(start + i).padStart(4, "0")}`).filter((id) => !have.has(id));
          if (!fresh.length) throw new Error("Those numbers already have links. Start after the last number.");
          lab.links.push(...fresh.map((chipId) => ({ chipId, url: `${baseUrl}/x/${chips}/tap?c=${chipId}&s=lab`, createdAt })));
          lab.runs.push({ prefix, start, count, baseUrl, createdAt });
          return structuredClone({ ...lab, added: fresh.length, skipped: count - fresh.length }) as T;
        }
        if (method === "PATCH") {
          const { chipIds = [], set } = (init.json ?? {}) as { chipIds?: string[]; set?: boolean };
          for (const l of lab.links) if (chipIds.includes(l.chipId)) l.setAt = set ? new Date().toISOString() : undefined;
          return structuredClone(lab) as T;
        }
        if (method === "DELETE") {
          const { chipIds = [] } = (init.json ?? {}) as { chipIds?: string[] };
          lab.links = lab.links.filter((l) => l.setAt || !chipIds.includes(l.chipId));
          return structuredClone(lab) as T;
        }
        if (method === "GET") return structuredClone(lab) as T;
      }
      // The delete dialog's contract check is a read: answer it with a sample.
      if (method === "GET" && /\/retire$/.test(path)) return { onchain: true, total: 3, owned: true, done: false } as T;
      // Archive and restore are answered in memory, so the archived state can be previewed; nothing is saved.
      const archiving = path.match(/^\/api\/admin\/keystones\/([^/?]+)$/)?.[1];
      const body = init.json as { archived?: unknown } | undefined;
      if (method === "PATCH" && archiving && data.details[archiving] && body && Object.keys(body).length === 1 && typeof body.archived === "boolean") {
        const archivedAt = body.archived ? new Date().toISOString() : undefined;
        const detail = data.details[archiving];
        detail.keystone = { ...detail.keystone, archivedAt };
        data.overview.keystones = data.overview.keystones.map((k) => (k.slug === archiving ? { ...k, archivedAt } : k));
        return structuredClone(detail.keystone) as T;
      }
      // The deploy form's gas estimate is a read: answer it with a sample.
      if (method === "POST" && /\/deploy$/.test(path) && (init.json as { estimateOnly?: boolean } | undefined)?.estimateOnly) {
        return { estimate: { gas: "1850000", costEth: "0.0000096", affordable: true } } as T;
      }
      const message = "Saving is off in the design lab. Nothing was changed.";
      setRefused(`${method} ${path}`);
      throw Object.assign(new Error(message), { status: 405 });
    },
    [data, labLinks]
  );

  return (
    <AdminApiOverride.Provider value={api}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber/30 bg-amber-dim px-4 py-2 text-[12px] text-amber sm:px-6">
        <span>
          Design lab: the operator console on this machine&apos;s data, no sign-in. Saving is off.
          {refused && <span className="ml-2 font-mono text-[11px] opacity-80">Refused: {refused}</span>}
        </span>
        <a href="/lab" className="text-amber underline-offset-4 hover:underline">
          Member screens
        </a>
      </div>
      <ConsoleRoot>
        <OperatorConsole onSignOut={() => {}} />
      </ConsoleRoot>
    </AdminApiOverride.Provider>
  );
}
