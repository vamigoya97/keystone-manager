/**
 * One-off: give every keystone a "Sample media" drop (a short clip, an audio
 * note and a QR code) so the vault's video, audio and QR tiles can be checked.
 *
 *   npx tsx scripts/seed-sample-media.ts --dry     list what it would do
 *   npx tsx scripts/seed-sample-media.ts           do it
 *
 * Each keystone gets its own files (its colors, seeded per keystone, so
 * every CID differs and deleting one keystone's drop can't touch another's),
 * generated with ffmpeg and pinned to Pinata's private network like vault
 * uploads. Keystones that already have a "Sample media" drop are skipped.
 * Remove a keystone's samples with Delete on that drop in the Drops tab.
 */
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { randomBytes } from "crypto";
import { config } from "dotenv";

config({ path: ".env.local" });

const { PinataSDK } = await import("pinata");
const { listKeystones, updateKeystone } = await import("../lib/store");
import type { Drop, GalleryItem } from "../lib/keystones";

const TITLE = "Sample media";
const dry = process.argv.includes("--dry");
const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

const keystones = await listKeystones();
const todo = keystones.filter((k) => !k.drops?.some((d) => d.title === TITLE));
console.log(`${keystones.length} keystones, ${todo.length} without "${TITLE}":`);
for (const k of keystones) console.log(`  ${todo.includes(k) ? "+" : "="} ${k.slug} (${k.gallery.length} items, ${k.drops?.length ?? 0} drops)`);
if (dry || !todo.length) process.exit(0);

if (!process.env.PINATA_JWT) throw new Error("PINATA_JWT is not set");
const pinata = new PinataSDK({ pinataJwt: process.env.PINATA_JWT });
const dir = mkdtempSync(path.join(tmpdir(), "sample-media-"));

const ffmpeg = (args: string[]) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const hex = (c: string) => c.replace("#", "0x");

async function pinPrivate(file: string, name: string, type: string, slug: string) {
  const up = await pinata.upload.private
    .file(new File([readFileSync(file)], name, { type }))
    .keyvalues({ keystone: slug, role: "gallery", uploadedBy: "seed-sample-media" });
  return { cid: up.cid, id: up.id };
}

try {
  for (const [n, k] of todo.entries()) {
    const [a, b] = k.palette;
    const video = path.join(dir, `${k.slug}.mp4`);
    const audio = path.join(dir, `${k.slug}.m4a`);

    // 8 s portrait clip: the keystone's two colors sweeping (seeded per keystone, so every file differs).
    ffmpeg([
      "-f", "lavfi", "-i", `gradients=s=720x1280:d=8:r=30:c0=${hex(a)}:c1=${hex(b)}:speed=0.02:seed=${n + 1}`,
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", video,
    ]);
    // 20 s audio note: a soft chord, pitched per keystone so every file differs.
    const f = 220 + n * 11;
    ffmpeg([
      "-f", "lavfi", "-i", `sine=frequency=${f}:duration=20`,
      "-f", "lavfi", "-i", `sine=frequency=${(f * 1.25).toFixed(1)}:duration=20`,
      "-f", "lavfi", "-i", `sine=frequency=${(f * 1.5).toFixed(1)}:duration=20`,
      "-filter_complex", "amix=inputs=3,volume=0.5,afade=t=in:d=1.5,afade=t=out:st=17:d=3",
      "-c:a", "aac", "-b:a", "96k", audio,
    ]);

    const clip = await pinPrivate(video, `${k.slug}-sample-clip.mp4`, "video/mp4", k.slug);
    const note = await pinPrivate(audio, `${k.slug}-sample-audio.m4a`, "audio/mp4", k.slug);

    const id = randomBytes(6).toString("hex");
    const now = new Date().toISOString();
    const drop: Drop = { id, title: TITLE, note: "A clip, an audio note and a QR code, to check how they look.", createdAt: now, sendAt: now };
    const items: GalleryItem[] = [
      { kind: "video", src: `private:${clip.cid}`, cid: clip.cid, private: true, pinataId: clip.id, alt: "Sample clip", width: 720, height: 1280, duration: 8, dropId: id },
      { kind: "audio", src: `private:${note.cid}`, cid: note.cid, private: true, pinataId: note.id, alt: "Sample audio note", width: 1, height: 1, duration: 20, wide: true, dropId: id },
      {
        kind: "qr",
        src: `qr:${randomBytes(6).toString("hex")}`,
        url: `${appUrl}/x/${k.slug}`,
        alt: "Sample QR code",
        text: `Opens ${k.name}'s keystone page. Tap to turn the card over.`,
        width: 1,
        height: 1,
        dropId: id,
      },
    ];
    await updateKeystone(k.slug, (e) => {
      e.gallery = [...e.gallery, ...items];
      e.drops = [...(e.drops ?? []), drop];
    });
    console.log(`  ✓ ${k.slug}: clip ${clip.cid.slice(0, 12)}…, audio ${note.cid.slice(0, 12)}…, QR`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
