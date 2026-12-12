import { RING_STYLES, STYLE_LIMITS, type RingFields, type RingStyle } from "@/lib/appearance";
import type { StyleGroup } from "./StyleControls";

/**
 * The Dial controls, the same wherever a dial is drawn (Claim Screen and Drops
 * Window per keystone, My Keystones per operator): look, then color, opacity,
 * thickness and distance from the edge (hidden when the look is None).
 */
export function dialGroup(value: RingFields, saved: Partial<RingFields> | undefined, standard: RingFields, set: (patch: Partial<RingFields>) => void): StyleGroup {
  const L = STYLE_LIMITS;
  return {
    title: "Dial",
    fields: [
      { label: "Look", choice: value.ringStyle, standard: standard.ringStyle, options: RING_STYLES, onChoice: (v) => set({ ringStyle: v as RingStyle }) },
      ...(value.ringStyle === "none"
        ? []
        : [
            { label: "Color", color: saved?.ringColor, standard: standard.ringColor, onColor: (c: string | undefined) => set({ ringColor: c }) },
            { label: "Opacity", value: value.ringOpacity, unit: "%", ...L.ringOpacity, standard: standard.ringOpacity, onChange: (v: number) => set({ ringOpacity: v }) },
            { label: "Thickness", value: value.ringWidth, unit: "px", ...L.ringWidth, standard: standard.ringWidth, onChange: (v: number) => set({ ringWidth: v }) },
            { label: "Distance from edge", value: value.ringGap, unit: "px", ...L.ringGap, standard: standard.ringGap, onChange: (v: number) => set({ ringGap: v }) },
          ]),
    ],
  };
}
