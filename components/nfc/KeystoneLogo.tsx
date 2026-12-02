"use client";

import { useId, useRef } from "react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { CRYSTAL_FACES, CRYSTAL_HALF, CRYSTAL_INK, CRYSTAL_PIXELS, CRYSTAL_SHAPES, CRYSTAL_SPARKLES } from "./keystoneGem";

/**
 * The Keystone mark: a crystal cluster on its rock (the physical keystone)
 * that turns into pixels (its digital twin) as it is secured. The same for every
 * operator, it follows the alignment process:
 *
 *   idle   → the crystals, grey and dim, breathing slowly
 *   tap    → the cluster pulses and a band of light sweeps across it as the chip is read
 *   claim  → the crystals in full colour, floating, sparkling at their tips
 *   forge  → half the cluster has turned to pixels, rock first; a third of them flicker
 *   locked → the rest turn, then the pixel cluster presses in and springs back, glowing
 *
 * The pixels are driven by CSS transitions (.ks-px in app/globals.css): 201 of
 * them, so no animation component per pixel, and none plays on first render.
 *
 * Only transform, opacity, filter and SVG paint animate; nothing in layout.
 */

export type KeystoneStage = "idle" | "tap" | "claim" | "forge" | "locked";

type StageValues = {
  /** Faceted gem opacity; a pair breathes between the two. */
  gem: number | [number, number];
  /** Gem colour: false shows it grey and dim. */
  lit: boolean;
  /** Light sweeps across the facets. */
  sweep: boolean;
  /** Sparkles twinkle on the facets. */
  sparkle: boolean;
  /** How much of the gem has turned to pixels. */
  pixels: "none" | "half" | "all";
  /** Glow layer opacity; a pair pulses between the two. */
  glow: number | [number, number];
  /** The whole mark's motion: still, a tap pulse, a float or a forge throb. */
  move: "still" | "pulse" | "float" | "throb";
};

/** Stage → values and the springs and easings between them. */
export const KEYSTONE_SEQUENCE: {
  stages: Record<KeystoneStage, StageValues>;
  transitions: {
    fade: Transition;
    breathe: Transition;
    gemOut: Transition;
    pixel: Transition & { stagger: number };
    flicker: Transition;
    sweep: Transition;
    sparkle: Transition & { stagger: number };
    glow: Transition;
    glowPulse: Transition;
    /** The whole mark: tap pulse (scale), claim float (y, share of size), forge throb (scale). */
    pulse: Transition & { scale: number[] };
    float: Transition & { y: number };
    throb: Transition & { scale: number[] };
    /**
     * The snap is a CSS animation (.ks-snap in app/globals.css): a quick press to
     * `pressScale`, then this spring (sampled into linear()) back to full size.
     */
    snap: { spring: { visualDuration: number; bounce: number }; pressScale: number; pressMs: number; delay: number };
  };
} = {
  stages: {
    idle: { gem: [0.45, 0.65], lit: false, sweep: false, sparkle: false, pixels: "none", glow: 0, move: "still" },
    tap: { gem: 1, lit: true, sweep: true, sparkle: false, pixels: "none", glow: [0, 0.45], move: "pulse" },
    claim: { gem: 1, lit: true, sweep: false, sparkle: true, pixels: "none", glow: 0.2, move: "float" },
    forge: { gem: 1, lit: true, sweep: false, sparkle: false, pixels: "half", glow: [0.15, 0.5], move: "throb" },
    locked: { gem: 0, lit: true, sweep: false, sparkle: false, pixels: "all", glow: 0.6, move: "still" },
  },
  transitions: {
    fade: { type: "spring", visualDuration: 0.4, bounce: 0 },
    breathe: { duration: 1.8, ease: "easeInOut", repeat: Infinity, repeatType: "mirror" },
    gemOut: { type: "spring", visualDuration: 0.6, bounce: 0, delay: 0.35 },
    pixel: { duration: 0.2, ease: "easeOut", stagger: 0.009 },
    flicker: { duration: 0.45, ease: "linear", repeat: Infinity, repeatType: "mirror" },
    sweep: { duration: 1.1, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.1 },
    sparkle: { duration: 1.2, ease: "easeInOut", repeat: Infinity, stagger: 0.22 },
    glow: { type: "spring", visualDuration: 0.5, bounce: 0 },
    glowPulse: { duration: 0.6, ease: "easeInOut", repeat: Infinity, repeatType: "mirror" },
    pulse: { duration: 1.2, ease: "easeInOut", repeat: Infinity, scale: [1, 1.1, 1] },
    float: { duration: 2.2, ease: "easeInOut", repeat: Infinity, y: 0.06 },
    throb: { duration: 0.7, ease: "easeInOut", repeat: Infinity, scale: [1, 1.05, 1] },
    snap: {
      spring: { visualDuration: 0.4, bounce: 0.5 },
      pressScale: 0.8,
      pressMs: 180,
      delay: 0.9,
    },
  },
};

const layer = "absolute inset-0 size-full overflow-visible";

/** A sequence entry's timing alone, without the values stored beside it. */
function timing({ scale: _scale, y: _y, stagger: _stagger, ...rest }: Transition & { scale?: unknown; y?: unknown; stagger?: unknown }): Transition {
  return rest;
}
const STAR = "M3 0 L3.55 2.45 L6 3 L3.55 3.55 L3 6 L2.45 3.55 L0 3 L2.45 2.45 Z";

export default function KeystoneLogo({
  stage,
  size = 48,
  className = "",
}: {
  stage: KeystoneStage;
  size?: number;
  className?: string;
}) {
  const reduced = useReducedMotion() ?? false;
  const id = useId().replace(/:/g, "");
  const v = KEYSTONE_SEQUENCE.stages[stage];
  const t = KEYSTONE_SEQUENCE.transitions;
  const instant = { duration: 0 } as const;

  // Snap only when the gem turns to pixels here; a screen that opens locked (the vault, a holder) shows it at rest.
  const first = useRef(stage);
  const snap = stage === "locked" && first.current !== "locked" && !reduced;

  const loop = !reduced;
  const move =
    !loop || v.move === "still"
      ? { scale: 1, y: 0 }
      : v.move === "pulse"
        ? { scale: t.pulse.scale, y: 0 }
        : v.move === "throb"
          ? { scale: t.throb.scale, y: 0 }
          : { scale: 1, y: [0, -t.float.y * size, 0] };
  const moveTransition = timing(!loop || v.move === "still" ? t.fade : v.move === "pulse" ? t.pulse : v.move === "throb" ? t.throb : t.float);
  const glow = Array.isArray(v.glow) ? (loop ? v.glow : v.glow[1]) : v.glow;
  const gem = Array.isArray(v.gem) ? (loop ? v.gem : v.gem[1]) : v.gem;

  return (
    <motion.div
      aria-hidden="true"
      className={`relative shrink-0 ${className}`}
      style={{ width: size, height: size }}
      initial={loop && v.move !== "still" ? undefined : false}
      animate={move}
      transition={moveTransition}
    >
      <motion.svg
        viewBox="0 0 48 48"
        className={layer}
        style={{ filter: "blur(5px)" }}
        initial={loop && Array.isArray(v.glow) ? undefined : false}
        animate={{ opacity: glow }}
        transition={reduced ? instant : Array.isArray(v.glow) ? t.glowPulse : { ...t.glow, delay: stage === "locked" ? 0.9 : 0 }}
      >
        {CRYSTAL_SHAPES.map((points, i) => (
          <polygon key={i} points={points} fill="#CFE5F7" />
        ))}
      </motion.svg>

      {/* Physical: the crystals on their rock. */}
      <motion.svg
        viewBox="0 0 48 48"
        className={layer}
        initial={loop && Array.isArray(v.gem) ? undefined : false}
        animate={{
          opacity: gem,
          filter: v.lit ? "saturate(1) brightness(1)" : "saturate(0) brightness(0.85)",
        }}
        transition={reduced ? instant : Array.isArray(v.gem) ? { opacity: t.breathe, filter: t.fade } : v.gem === 0 ? t.gemOut : t.fade}
      >
        {CRYSTAL_FACES.map(([points, fill, outlined], i) =>
          outlined ? (
            <polygon key={i} points={points} fill={fill} stroke={CRYSTAL_INK} strokeWidth="0.55" strokeLinejoin="round" />
          ) : (
            <polygon key={i} points={points} fill={fill} />
          ),
        )}
      </motion.svg>

      {/* Tap: a band of light across the crystals, clipped to them. */}
      {v.sweep && !reduced && (
        <svg viewBox="0 0 48 48" className={layer}>
          <defs>
            <clipPath id={`${id}-clip`}>
              {CRYSTAL_SHAPES.map((points, i) => (
                <polygon key={i} points={points} />
              ))}
            </clipPath>
            <linearGradient id={`${id}-band`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g clipPath={`url(#${id}-clip)`}>
            <g transform="rotate(18 24 24)">
              <motion.rect
                y="-6"
                width="11"
                height="60"
                fill={`url(#${id}-band)`}
                initial={{ x: -14, opacity: 0 }}
                animate={{ x: 52, opacity: [0, 1, 1, 0] }}
                transition={t.sweep}
              />
            </g>
          </g>
        </svg>
      )}

      {/* Claim: sparkles at the crystal tips. */}
      {v.sparkle &&
        !reduced &&
        CRYSTAL_SPARKLES.map(([x, y, s], i) => {
          const d = (7 * s * size) / 48;
          return (
            <motion.svg
              key={i}
              viewBox="0 0 6 6"
              className="absolute"
              style={{ left: (x / 48) * size - d / 2, top: (y / 48) * size - d / 2, width: d, height: d }}
              initial={{ opacity: 0, scale: 0.3, rotate: 0 }}
              animate={{ opacity: [0, 1, 0], scale: [0.2, 1, 0.2], rotate: [0, 90, 0] }}
              transition={{ ...timing(t.sparkle), delay: i * t.sparkle.stagger }}
            >
              <path d={STAR} fill="#FFFFFF" />
            </motion.svg>
          );
        })}

      {/* Digital: the same cluster in pixels (CSS transitions, .ks-px). */}
      <svg
        viewBox="0 0 48 48"
        className={`${layer} ks-px ${reduced ? "ks-still" : ""} ${snap ? "ks-snap" : ""}`}
        data-ks={v.pixels}
        shapeRendering="crispEdges"
      >
        {CRYSTAL_PIXELS.map(([x, y, fill, rank]) => {
          const early = rank < CRYSTAL_HALF;
          const style = {
            ["--ks-d" as string]: `${rank * t.pixel.stagger * 1000}ms`,
            ["--ks-dl" as string]: `${Math.max(0, rank - CRYSTAL_HALF) * t.pixel.stagger * 1000}ms`,
            animationDelay: `${(rank % 5) * 90}ms`,
          };
          return (
            <rect
              key={rank}
              x={x}
              y={y}
              width="2"
              height="2"
              fill={fill}
              className={early ? (rank % 3 === 1 ? "h1 fl" : "h1") : "h2"}
              style={style}
            />
          );
        })}
      </svg>
    </motion.div>
  );
}
