import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { toPublic, type GalleryItem } from "@/lib/keystones";
import { listKeystones } from "@/lib/store";
import { resolveGallery } from "@/lib/pinata/private";
import { memberItem } from "@/lib/gallery";
import DialLab from "@/components/lab/DialLab";

export const metadata: Metadata = { title: "Lab · Fine dial" };
export const dynamic = "force-dynamic";

/**
 * Design lab (development only): the Fine dial claim control (components/nfc/FineDial.tsx)
 * on the real claim screen, with a real keystone, in every claim state and as a playable flow.
 */
export default async function DialLabPage({ searchParams }: { searchParams: Promise<{ k?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const keystones = await listKeystones();
  if (!keystones.length) notFound();
  const { k } = await searchParams;
  const current = keystones.find((x) => x.slug === k) ?? keystones.find((x) => x.gallery.length) ?? keystones[0];
  let items: GalleryItem[] = [];
  try {
    items = await resolveGallery(current.gallery.map(memberItem));
  } catch {
    items = current.gallery.filter((g) => !g.private);
  }
  return (
    <DialLab
      keystone={toPublic(current)}
      options={keystones.map((x) => ({ slug: x.slug, name: x.name }))}
      items={items.map((g, i) => ({ ...g, key: g.key ?? `${g.src}#${i}` }))}
    />
  );
}
