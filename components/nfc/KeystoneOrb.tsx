"use client";

import { useId, useRef, type KeyboardEvent, type MouseEvent } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type Transition } from "motion/react";

/**
 * The Keystone orb: the claim control, bottom left of the claim screen. The
 * same for every operator, in black, white and greys only, it follows the claim:
 *
 *   idle     → a solid orb, dim and still (no tap yet, or the tap failed)
 *   aligning → solid, its meridians spinning and latitude rings sweeping down the globe
 *   ready    → every line stops at rest and rings ripple outward from the orb: tap it to secure (sign-in opens)
 *   signing  → solid and still while sign-in is open
 *   forging  → no longer solid: a glassy wireframe of dashed lines, spinning slowly while the token is minted
 *   enter    → the dashed orb waits at the start of a track: slide it to the right to enter the vault
 *   vault    → the dashed orb at rest (the vault's corner)
 *
 * Depth: a lit sphere (highlight upper left, falling off to a dark edge, a rim
 * light and a specular glint) over a soft ground shadow; the lines fade towards
 * the edge so they read as wrapping round it. Each line is its own layer moved
 * by transform (meridians: scaleX; latitudes: y and scale); only transform and
 * opacity animate, plus dash offsets while forging. Nothing in layout.
 */

export type OrbStage = "idle" | "aligning" | "ready" | "signing" | "forging" | "enter" | "vault";

type StageValues = {
  /** Solid orb opacity (else the glassy dashed wireframe shows). */
  solid: number;
  /** Whole-orb opacity. */
  opacity: number;
  /** Meridians turning: a full turn takes this many seconds; 0 = still. */
  spin: number;
  /** Latitude rings sweeping down the globe: one pass takes this many seconds; 0 = still. */
  sweep: number;
  /** Ready: rings ripple outward, inviting the tap (the orb itself stays still). */
  ripple: boolean;
  /** Enter: a nudge to the right hinting at the slide. */
  nudge: boolean;
};

/** Stage → values and the springs and easings between them. */
export const ORB_SEQUENCE: {
  stages: Record<OrbStage, StageValues>;
  transitions: {
    fade: Transition;
    toWire: Transition;
    settle: Transition;
    lines: Transition;
    ripple: Transition & { scale: number[]; opacity: number[]; stagger: number; rings: number };
    nudge: Transition & { x: number[] };
    slideBack: Transition;
    slideHome: Transition;
  };
  /** How far along the track a slide must reach to enter the vault. */
  enterAt: number;
} = {
  stages: {
    idle: { solid: 1, opacity: 0.55, spin: 0, sweep: 0, ripple: false, nudge: false },
    aligning: { solid: 1, opacity: 1, spin: 1.8, sweep: 2.4, ripple: false, nudge: false },
    ready: { solid: 1, opacity: 1, spin: 0, sweep: 0, ripple: true, nudge: false },
    signing: { solid: 1, opacity: 0.85, spin: 0, sweep: 0, ripple: false, nudge: false },
    forging: { solid: 0, opacity: 1, spin: 3.2, sweep: 0, ripple: false, nudge: false },
    enter: { solid: 0, opacity: 1, spin: 0, sweep: 0, ripple: false, nudge: true },
    vault: { solid: 0, opacity: 1, spin: 0, sweep: 0, ripple: false, nudge: false },
  },
  transitions: {
    fade: { type: "spring", visualDuration: 0.35, bounce: 0 },
    toWire: { type: "spring", visualDuration: 0.6, bounce: 0 },
    settle: { type: "spring", visualDuration: 0.55, bounce: 0.25 },
    lines: { duration: 0.45, ease: "easeInOut" },
    ripple: { duration: 2.1, ease: [0.2, 0.6, 0.35, 1], repeat: Infinity, scale: [1, 1.85], opacity: [0.6, 0], stagger: 0.7, rings: 3 },
    nudge: { duration: 1.2, ease: "easeInOut", repeat: Infinity, repeatDelay: 1, x: [0, 10, 0] },
    slideBack: { type: "spring", visualDuration: 0.35, bounce: 0.3 },
    slideHome: { type: "spring", visualDuration: 0.25, bounce: 0 },
  },
  enterAt: 0.75,
};

/** The globe: centre and radius in the 48-unit box (room below for the ground shadow). */
const CX = 24;
const CY = 23;
const R = 19;
/** Latitude rings are seen slightly from above: their height is this share of their width. */
const TILT = 0.26;

/** Eight meridians an eighth of a turn apart; at rest each sits at its own angle. */
const MERIDIANS = [0, 1, 2, 3, 4, 5, 6, 7];
const MERIDIAN_REST = MERIDIANS.map((i) => Math.cos((i * Math.PI) / 8 + Math.PI / 16));
/** Five latitude rings; at rest they sit at these heights (share of the radius, + is down). */
const LATITUDE_REST = [-0.72, -0.38, 0, 0.38, 0.72];
/** One latitude pass, top to bottom: heights, the ring's size there, and its opacity (fading at the poles). */
const PASS = Array.from({ length: 11 }, (_, k) => -0.96 + (1.92 * k) / 10);
const PASS_SCALE = PASS.map((p) => Math.sqrt(1 - p * p));
const PASS_OPACITY = PASS.map((p) => Math.min(1, (1 - Math.abs(p)) * 3));

/** Greys only. */
const INK = {
  line: "#161616",
  wire: "#EDEDEA",
  shadow: "#000000",
};

const layer = "absolute inset-0 size-full overflow-visible";
/** The lines fade towards the edge of the globe, so they wrap round it (sizes in px for an orb `size` wide). */
const depthMask = (size: number) => {
  const u = size / 48;
  return `radial-gradient(circle ${R * u}px at ${CX * u}px ${CY * u}px, #000 0%, #000 55%, rgba(0,0,0,0.25) 100%, transparent 106%)`;
};

function timing({
  scale: _scale,
  x: _x,
  opacity: _opacity,
  stagger: _stagger,
  rings: _rings,
  ...rest
}: Transition & { scale?: unknown; x?: unknown; opacity?: unknown; stagger?: unknown; rings?: unknown }): Transition {
  return rest;
}

export default function KeystoneOrb({ stage, size = 56 }: { stage: OrbStage; size?: number }) {
  const reduced = useReducedMotion() ?? false;
  const id = useId().replace(/:/g, "");
  const v = ORB_SEQUENCE.stages[stage];
  const t = ORB_SEQUENCE.transitions;
  const instant = { duration: 0 } as const;
  const spinning = v.spin > 0 && !reduced;
  const sweeping = v.sweep > 0 && !reduced;
  const wire = v.solid < 1;
  // Lines keep their stroke through the squash (non-scaling), so widths and dashes are set in px.
  const unit = size / 48;
  const stroke = {
    stroke: wire ? INK.wire : INK.line,
    strokeOpacity: wire ? 0.95 : 0.3,
    strokeWidth: (wire ? 1.05 : 0.8) * unit,
    strokeDasharray: wire ? `${2.2 * unit} ${2 * unit}` : undefined,
  };
  const flow = stage === "forging" && !reduced ? "ks-orb-flow" : undefined;

  return (
    <motion.div
      aria-hidden="true"
      className="relative shrink-0"
      style={{ width: size, height: size }}
      initial={false}
      animate={{ opacity: v.opacity }}
      transition={reduced ? instant : t.fade}
    >
      {/* Ground shadow. */}
      <svg viewBox="0 0 48 48" className={layer}>
        <defs>
          <radialGradient id={`${id}-ground`}>
            <stop offset="0" stopColor={INK.shadow} stopOpacity="0.45" />
            <stop offset="1" stopColor={INK.shadow} stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx={CX} cy="44.6" rx="15" ry="2.6" fill={`url(#${id}-ground)`} />
      </svg>

      {/* Ready: rings ripple outward from the orb's edge. */}
      {v.ripple &&
        !reduced &&
        Array.from({ length: t.ripple.rings }, (_, i) => (
          <motion.span
            key={i}
            className="pointer-events-none absolute rounded-full border border-[#F2F2F0] shadow-[0_0_0_0.5px_rgba(0,0,0,0.35)]"
            style={{ left: (CX - R) * unit, top: (CY - R) * unit, width: 2 * R * unit, height: 2 * R * unit }}
            initial={{ scale: 1, opacity: 0 }}
            animate={{ scale: t.ripple.scale, opacity: t.ripple.opacity }}
            transition={{ ...timing(t.ripple), delay: i * t.ripple.stagger }}
          />
        ))}

      <div className="absolute inset-0">
        {/* Solid: a lit sphere, highlight upper left, falling off to a dark edge, with a rim light. */}
        <motion.div className={layer} initial={false} animate={{ opacity: v.solid }} transition={reduced ? instant : t.toWire}>
          <svg viewBox="0 0 48 48" className={layer}>
            <defs>
              <radialGradient id={`${id}-body`} cx="0.36" cy="0.3" r="0.78">
                <stop offset="0" stopColor="#FFFFFF" />
                <stop offset="0.28" stopColor="#E4E4E1" />
                <stop offset="0.62" stopColor="#9A9A97" />
                <stop offset="0.88" stopColor="#4A4A48" />
                <stop offset="1" stopColor="#262626" />
              </radialGradient>
              <radialGradient id={`${id}-rim`} cx="0.66" cy="0.74" r="0.62">
                <stop offset="0.72" stopColor="#FFFFFF" stopOpacity="0" />
                <stop offset="0.93" stopColor="#FFFFFF" stopOpacity="0.28" />
                <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx={CX} cy={CY} r={R} fill={`url(#${id}-body)`} />
            <circle cx={CX} cy={CY} r={R} fill={`url(#${id}-rim)`} />
          </svg>
        </motion.div>

        {/* Wireframe: a faint glassy volume under the dashed lines. */}
        <motion.div
          className={layer}
          initial={false}
          animate={{ opacity: 1 - v.solid }}
          transition={reduced ? instant : { ...t.toWire, delay: wire ? 0.15 : 0 }}
        >
          <svg viewBox="0 0 48 48" className={layer}>
            <defs>
              <radialGradient id={`${id}-glass`} cx="0.36" cy="0.3" r="0.8">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.2" />
                <stop offset="0.45" stopColor="#2A2A2A" stopOpacity="0.38" />
                <stop offset="1" stopColor="#000000" stopOpacity="0.68" />
              </radialGradient>
            </defs>
            <circle cx={CX} cy={CY} r={R} fill={`url(#${id}-glass)`} />
          </svg>
        </motion.div>

        {/* The lines: meridians and latitudes, fading towards the edge. */}
        <div
          className={`${layer} ${wire ? "[filter:drop-shadow(0_0_0.8px_rgba(0,0,0,0.75))]" : ""}`}
          style={{ maskImage: depthMask(size), WebkitMaskImage: depthMask(size) }}
        >
          {MERIDIANS.map((i) => (
            <motion.div
              key={`m${i}-${spinning ? v.spin : "still"}`}
              className={layer}
              style={{ originX: `${(CX / 48) * 100}%`, originY: `${(CY / 48) * 100}%` }}
              initial={spinning ? { scaleX: 1 } : false}
              animate={{ scaleX: spinning ? [1, -1] : MERIDIAN_REST[i] }}
              transition={
                spinning
                  ? { duration: v.spin / 2, ease: [0.37, 0, 0.63, 1], repeat: Infinity, delay: (i * v.spin) / 16 }
                  : reduced
                  ? instant
                  : t.settle
              }
            >
              <svg viewBox="0 0 48 48" className={layer} fill="none">
                <motion.ellipse
                  cx={CX}
                  cy={CY}
                  rx={R}
                  ry={R}
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  className={flow}
                  initial={false}
                  animate={{ stroke: stroke.stroke, strokeOpacity: stroke.strokeOpacity }}
                  transition={reduced ? instant : t.lines}
                  strokeWidth={stroke.strokeWidth}
                  strokeDasharray={stroke.strokeDasharray}
                />
              </svg>
            </motion.div>
          ))}
          {LATITUDE_REST.map((rest, i) => (
            <motion.div
              key={`l${i}-${sweeping ? v.sweep : "still"}`}
              className={layer}
              style={{ originX: `${(CX / 48) * 100}%`, originY: `${(CY / 48) * 100}%` }}
              initial={sweeping ? { y: PASS[0] * R * unit, scale: PASS_SCALE[0], opacity: 0 } : false}
              animate={
                sweeping
                  ? { y: PASS.map((p) => p * R * unit), scale: PASS_SCALE, opacity: PASS_OPACITY }
                  : { y: rest * R * unit, scale: Math.sqrt(1 - rest * rest), opacity: 1 }
              }
              transition={
                sweeping
                  ? { duration: v.sweep, ease: "linear", repeat: Infinity, delay: (i * v.sweep) / LATITUDE_REST.length }
                  : reduced
                  ? instant
                  : t.settle
              }
            >
              <svg viewBox="0 0 48 48" className={layer} fill="none">
                <motion.ellipse
                  cx={CX}
                  cy={CY}
                  rx={R}
                  ry={R * TILT}
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  className={flow}
                  initial={false}
                  animate={{ stroke: stroke.stroke, strokeOpacity: stroke.strokeOpacity }}
                  transition={reduced ? instant : t.lines}
                  strokeWidth={stroke.strokeWidth}
                  strokeDasharray={stroke.strokeDasharray}
                />
              </svg>
            </motion.div>
          ))}
        </div>

        {/* Edge and glint: a dark rim on the solid orb, a dashed outline on the wireframe; a specular highlight on top. */}
        <svg viewBox="0 0 48 48" className={layer} fill="none">
          <defs>
            <radialGradient id={`${id}-spec`}>
              <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </radialGradient>
          </defs>
          <motion.circle
            cx={CX}
            cy={CY}
            r={R - 0.4}
            initial={false}
            animate={{ opacity: v.solid }}
            transition={reduced ? instant : t.toWire}
            stroke="#000000"
            strokeOpacity="0.35"
            strokeWidth="0.8"
          />
          <motion.circle
            cx={CX}
            cy={CY}
            r={R}
            className={flow}
            initial={false}
            animate={{ opacity: 1 - v.solid }}
            transition={reduced ? instant : t.toWire}
            stroke={INK.wire}
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeDasharray="2.2 2"
            style={{ filter: "drop-shadow(0 0 0.6px rgba(0,0,0,0.8))" }}
          />
          <motion.g initial={false} animate={{ opacity: wire ? 0.45 : 1 }} transition={reduced ? instant : t.toWire}>
            <ellipse cx="16.5" cy="13.5" rx="5.5" ry="3.4" fill={`url(#${id}-spec)`} transform="rotate(-32 16.5 13.5)" />
            <circle cx="15.6" cy="12.8" r="1.1" fill="#FFFFFF" />
          </motion.g>
        </svg>
      </div>
    </motion.div>
  );
}

/**
 * Enter: the dashed orb at the start of a track. Slide it to the right to
 * enter the vault; short of the mark it springs back. With a keyboard, Enter,
 * Space or the right arrow enters (a slide needs a pointer).
 */
export function OrbSlider({ label, onEnter, size = 56 }: { label: string; onEnter?: () => void; size?: number }) {
  const reduced = useReducedMotion() ?? false;
  const track = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const x = useMotionValue(0);
  const hint = useTransform(x, [0, 120], [1, 0]);
  const t = ORB_SEQUENCE.transitions;
  const entering = useRef(false);

  function enter() {
    if (entering.current) return;
    entering.current = true;
    onEnter?.();
  }

  function release() {
    const room = (track.current?.offsetWidth ?? 0) - (handle.current?.offsetWidth ?? 0);
    if (room > 0 && x.get() >= room * ORB_SEQUENCE.enterAt) {
      animate(x, room, reduced ? { duration: 0 } : t.slideHome).then(enter);
    } else {
      animate(x, 0, reduced ? { duration: 0 } : t.slideBack);
    }
  }

  function onClick(e: MouseEvent) {
    // Pointer users slide; a click from the keyboard (detail 0) enters.
    if (e.detail === 0) enter();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      enter();
    }
  }

  return (
    <div ref={track} className="pointer-events-auto relative flex h-16 flex-1 items-center">
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 right-0 flex items-center gap-2.5 pl-[76px] text-[var(--p-ink)]"
        style={{ opacity: hint }}
      >
        <svg
          viewBox="0 0 24 12"
          className="h-3 w-6 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 2l4 4-4 4M10 2l4 4-4 4M18 2l4 4-4 4" />
        </svg>
        <span className="h-px min-w-4 flex-1 border-t border-dashed border-current opacity-40" />
      </motion.span>
      {/* Where the orb goes: the vault's slot at the end of the track. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-[4px] top-1/2 size-14 -translate-y-1/2 rounded-full border border-dashed border-current opacity-40"
      />
      <motion.button
        ref={handle}
        type="button"
        aria-label={`${label}: slide the orb to the right, or press Enter`}
        className="relative grid size-16 shrink-0 cursor-grab touch-none place-items-center rounded-full text-[var(--p-ink)] focus-visible:outline-offset-2 active:cursor-grabbing"
        style={{ x }}
        drag="x"
        dragConstraints={track}
        dragElastic={0.04}
        dragMomentum={false}
        onDragEnd={release}
        onClick={onClick}
        onKeyDown={onKeyDown}
      >
        <motion.span
          className="grid place-items-center"
          initial={reduced ? false : undefined}
          animate={{ x: reduced ? 0 : t.nudge.x }}
          transition={reduced ? { duration: 0 } : timing(t.nudge)}
        >
          <KeystoneOrb stage="enter" size={size} />
        </motion.span>
      </motion.button>
    </div>
  );
}
