"use client";

/* eslint-disable @next/next/no-img-element */

import { useReducedMotion } from "motion/react";
import type { ThemeMedia } from "@/lib/keystones";
import { mediaUrl } from "@/lib/theme";
import { saturationFilter } from "@/lib/appearance";

/** Decorative background stays separate from private vault media. */
export default function MemberBackground({ media, saturation = 100, opacity = 100, dim = 0 }: { media?: ThemeMedia; /** % (operator setting); 100 as uploaded. */ saturation?: number; /** % (operator setting); lower lets the page color through. */ opacity?: number; /** % darkened (operator setting); none unless they choose it. */ dim?: number }) {
  const reduceMotion = useReducedMotion();
  if (!media) return null;
  const src = mediaUrl(media.src);
  const style = { filter: saturationFilter(saturation), opacity: opacity === 100 ? undefined : opacity / 100 };
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {media.kind === "video" ? <video key={`${src}-${reduceMotion}`} src={src} autoPlay={!reduceMotion} muted loop playsInline preload="metadata" className="h-full w-full object-cover" style={style} /> : <img src={src} alt="" className="h-full w-full object-cover" style={style} />}
      {dim > 0 && <div className="absolute inset-0 bg-black" style={{ opacity: dim / 100 }} />}
    </div>
  );
}
