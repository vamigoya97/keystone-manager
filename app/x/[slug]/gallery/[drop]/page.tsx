import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { toPublic } from "@/lib/keystones";
import { getMemberKeystone } from "@/lib/store";
import Gallery from "@/components/nfc/Gallery";

type Params = Promise<{ slug: string; drop: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const keystone = await getMemberKeystone((await params).slug);
  return { title: keystone ? `${keystone.name} · Drop` : "Not found" };
}

/** One drop's vault, opened from the Drops window (holders it went to only; checked in the browser via /api/k/<slug>/access). */
export default async function DropPage({ params }: { params: Params }) {
  const { slug, drop } = await params;
  const keystone = await getMemberKeystone(slug);
  if (!keystone) notFound();
  if (keystone.slug !== slug) redirect(`/x/${keystone.slug}/gallery/${encodeURIComponent(drop)}`);

  return <Gallery key={drop} keystone={toPublic(keystone)} dropId={drop} />;
}
