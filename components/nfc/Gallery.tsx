"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { galleryKind, type GalleryItem, type PublicKeystone } from "@/lib/keystones";
import { useAccess } from "@/lib/useAccess";
import { itemDrop, markDropsSeen, newDropIds } from "@/lib/drops";
import { useHoldsOthers } from "./member";
import { PlateDrops, PlateVault, PlateViewer } from "./plate";

/**
 * The vault: holders only. Everyone else goes back to the keystone page to secure it.
 *
 * With two or more vaults to open (the original set and drops), /x/<slug>/gallery
 * is the Drops window and each one opens at /x/<slug>/gallery/<drop>. With one,
 * the gallery page is that vault, new drops leading it marked New.
 */
export default function Gallery({ keystone, dropId }: { keystone: PublicKeystone; dropId?: string }) {
  const { slug } = keystone;
  const router = useRouter();
  // Items come from the server only once it has confirmed access.
  const { status, gallery: all, drops, claimedAt } = useAccess(slug);
  const [open, setOpen] = useState<number | null>(null);
  const holdsOthers = useHoldsOthers(slug);

  useEffect(() => {
    if (status === "signed-out" || status === "not-holder" || status === "revoked") {
      router.replace(`/x/${slug}`);
    }
  }, [status, slug, router]);

  const holder = status === "holder";
  const many = drops.length > 1;
  const drop = dropId ? drops.find((d) => d.id === dropId) : undefined;
  // A drop that isn't (or is no longer) theirs to open: back to the gallery page.
  useEffect(() => {
    if (holder && dropId && !drop) router.replace(`/x/${slug}/gallery`);
  }, [holder, dropId, drop, slug, router]);

  const mode: "drops" | "drop" | "vault" = dropId ? "drop" : many ? "drops" : "vault";
  const items = mode === "drop" ? all.filter((g) => itemDrop(g) === dropId) : all;
  const imagesReady = useFirstImages(holder && mode !== "drops" ? items : null);

  // Which drops this browser hasn't shown yet. In the Drops window they stay New until
  // opened; a single vault shows them all at once, so they count as seen there.
  const [newDrops, setNewDrops] = useState<string[]>([]);
  const dropKey = holder ? `${mode}:${drops.map((d) => d.id).join(",")}` : null;
  useEffect(() => {
    if (dropKey === null) return;
    const ids = newDropIds(slug, drops, claimedAt);
    setNewDrops((prev) => [...new Set([...prev, ...ids])]);
    if (mode === "vault") markDropsSeen(slug, ids);
    if (mode === "drop" && dropId) markDropsSeen(slug, [dropId]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropKey, slug]);

  if (mode === "drops") {
    return (
      <PlateDrops
        keystone={keystone}
        drops={holder ? drops : []}
        items={holder ? all : []}
        newDrops={newDrops}
        loading={!holder}
        myKeystones={holder && holdsOthers}
        onOpen={(id) => {
          markDropsSeen(slug, [id]);
          router.push(`/x/${slug}/gallery/${encodeURIComponent(id)}`);
        }}
      />
    );
  }

  return (
    <>
      <PlateVault
        keystone={keystone}
        items={holder ? items : []}
        loading={!holder || !imagesReady || (mode === "drop" && !drop)}
        onOpen={setOpen}
        drops={holder ? drops : []}
        newDrops={mode === "vault" ? newDrops : []}
        drop={mode === "drop" ? drop : undefined}
        onAllDrops={mode === "drop" && many ? () => router.push(`/x/${slug}/gallery`) : undefined}
        myKeystones={holder && holdsOthers}
      />
      {open !== null && holder && items[open] && (
        <PlateViewer items={items} index={open} onIndex={setOpen} onClose={() => setOpen(null)} logo={keystone.tokenImage} />
      )}
    </>
  );
}

/**
 * True once the vault's first images have loaded (or failed), so the gallery and
 * the description can appear together instead of tiles popping in one by one.
 * Gives up waiting after 3 seconds; videos, audio and QR cards don't hold it up.
 */
function useFirstImages(items: GalleryItem[] | null, count = 6, timeoutMs = 3000) {
  const [ready, setReady] = useState(false);
  const srcs = (items ?? []).filter((i) => galleryKind(i) === "image").slice(0, count).map((i) => i.src);
  const key = items ? srcs.join("|") : null;
  useEffect(() => {
    if (key === null) { setReady(false); return; }
    if (!key) { setReady(true); return; }
    let done = false;
    const finish = () => { if (!done) { done = true; setReady(true); } };
    const timer = setTimeout(finish, timeoutMs);
    Promise.all(
      key.split("|").map((src) => new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = img.onerror = () => resolve();
        img.src = src;
      })),
    ).then(finish);
    return () => { done = true; clearTimeout(timer); };
  }, [key, timeoutMs]);
  return ready;
}
