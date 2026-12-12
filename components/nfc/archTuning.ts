"use client";

import { createContext, useContext } from "react";

/**
 * The arch claim control's numbers (components/nfc/ArchClaim.tsx). The live
 * claim screen always uses ARCH_DEFAULTS; the lab's tuning panel
 * (components/lab/ArchTuner.tsx) overrides them through ArchTuningContext so
 * they can be tried without a deploy, then copied here to make them live.
 */
export type ArchTuning = {
  /** Arch width, px (the closed arch). */
  width: number;
  /** Outline thickness, px. */
  stroke: number;
  /** Words under the arch, px. */
  textSize: number;
  /** Stones dropping in: how far they fall (drawing units; the arch is 148 wide), spring time, bounce, delay between rows. */
  dropHeight: number;
  dropDuration: number;
  dropBounce: number;
  dropStagger: number;
  /** Tap keystone: the light running up the sides, one cycle in seconds, and its brightness. */
  alignLight: number;
  alignStrength: number;
  /** Tap keystone: how high the keystone bobs (drawing units) and one bob in seconds. */
  hoverLift: number;
  hoverPeriod: number;
  /** After sign-in: the shortest time the keystone takes to seat (ms), and one light run down in seconds. */
  seatMs: number;
  forgeLight: number;
  /** Hold to enter: how long (ms), how far each stone moves out (drawing units), doorway light at full hold. */
  holdMs: number;
  spread: number;
  doorLight: number;
};

export const ARCH_DEFAULTS: ArchTuning = {
  width: 50,
  stroke: 0.8,
  textSize: 11.5,
  dropHeight: 60,
  dropDuration: 0.42,
  dropBounce: 0.32,
  dropStagger: 0.075,
  alignLight: 1.3,
  alignStrength: 0.5,
  hoverLift: 5,
  hoverPeriod: 2.2,
  seatMs: 3200,
  forgeLight: 0.9,
  holdMs: 1000,
  spread: 14,
  doorLight: 0.9,
};

/** Slider ranges and labels for the lab, grouped by step. */
export const ARCH_KNOBS: { group: string; knobs: { key: keyof ArchTuning; label: string; min: number; max: number; step: number; unit?: string }[] }[] = [
  {
    group: "Size",
    knobs: [
      { key: "width", label: "Arch width", min: 30, max: 120, step: 1, unit: "px" },
      { key: "stroke", label: "Outline", min: 0.3, max: 2, step: 0.1, unit: "px" },
      { key: "textSize", label: "Text", min: 9, max: 16, step: 0.5, unit: "px" },
    ],
  },
  {
    group: "Stones drop in",
    knobs: [
      { key: "dropHeight", label: "Fall height", min: 10, max: 150, step: 1 },
      { key: "dropDuration", label: "Fall time", min: 0.15, max: 1.2, step: 0.01, unit: "s" },
      { key: "dropBounce", label: "Bounce", min: 0, max: 0.8, step: 0.01 },
      { key: "dropStagger", label: "Row delay", min: 0, max: 0.3, step: 0.005, unit: "s" },
    ],
  },
  {
    group: "Tap keystone",
    knobs: [
      { key: "alignLight", label: "Light cycle", min: 0.4, max: 3, step: 0.05, unit: "s" },
      { key: "alignStrength", label: "Light strength", min: 0, max: 1, step: 0.05 },
      { key: "hoverLift", label: "Keystone bob", min: 0, max: 15, step: 0.5 },
      { key: "hoverPeriod", label: "Bob time", min: 0.6, max: 5, step: 0.1, unit: "s" },
    ],
  },
  {
    group: "Forging",
    knobs: [
      { key: "seatMs", label: "Seat time", min: 0, max: 6000, step: 100, unit: "ms" },
      { key: "forgeLight", label: "Light run", min: 0.3, max: 2.5, step: 0.05, unit: "s" },
    ],
  },
  {
    group: "Hold to enter",
    knobs: [
      { key: "holdMs", label: "Hold time", min: 300, max: 3000, step: 50, unit: "ms" },
      { key: "spread", label: "Stones part", min: 0, max: 40, step: 1 },
      { key: "doorLight", label: "Doorway light", min: 0, max: 1, step: 0.05 },
    ],
  },
];

export const ArchTuningContext = createContext<ArchTuning>(ARCH_DEFAULTS);
export const useArchTuning = () => useContext(ArchTuningContext);
