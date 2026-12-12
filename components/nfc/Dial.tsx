"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import type { OrbStage } from "./KeystoneOrb";

/**
 * Dial (research doc, Track A, A-R2 "Ring"): one continuous line of light
 * around the keystone's artwork, no ticks or segments. The artwork itself is
 * the button: tap it to sign in, hold it to enter. One plain line of wording
 * sits on the artwork's bottom edge. PlateClaim shows it with control="dial".
 *
 *   idle     → the ring dim (no tap yet)
 *   aligning → the ring lit, a brighter wave circling it, while the chip is checked
 *   ready    → the ring lit and breathing: tap the artwork
 *   signing  → the ring lit, the wave circling, while sign-in is open
 *   forging  → the ring lit, the wave circling, while the keystone is minted
 *   enter    → the ring lit: hold the artwork; it fills clockwise as you hold
 *   failed   → the ring red
 *
 * Rules (Victor, 2026-12-11/12): the ring 2 px off the artwork's edge, no
 * segments, no glow, nothing beyond it; wording only, no chips or panels.
 * Under reduced motion nothing loops and one press enters.
 */

const GAP = 4; // px between the artwork's edge and the ring's centre line

/** Ways the ring can be drawn, to make it stand out on any artwork or background (compared in /lab/dial). */
export const RING_LOOKS = {
  plain: { name: "Plain", note: "1.6 px white line", line: 1.6, color: "#FFFFFF" },
  shadow: { name: "Soft shadow", note: "White line, a soft dark shadow under it", line: 1.6, color: "#FFFFFF", filter: "drop-shadow(0 1px 2px rgb(0 0 0 / 0.6))" },
  keyline: { name: "Dark keyline", note: "White line on a wider dark band (live)", line: 1.6, color: "#FFFFFF", under: { width: 4.5, color: "rgb(0 0 0 / 0.38)" } },
  bold: { name: "Bold + shadow", note: "2.4 px white line, soft shadow", line: 2.4, color: "#FFFFFF", filter: "drop-shadow(0 1px 3px rgb(0 0 0 / 0.55))" },
  halo: { name: "Light halo", note: "White line with a faint white halo", line: 1.8, color: "#FFFFFF", filter: "drop-shadow(0 0 3px rgb(255 255 255 / 0.75)) drop-shadow(0 1px 2px rgb(0 0 0 / 0.35))" },
  warm: { name: "Warm gold", note: "2 px pale gold line, soft shadow", line: 2, color: "#F4D6A0", filter: "drop-shadow(0 1px 2px rgb(0 0 0 / 0.55))" },
  ice: { name: "Ice blue", note: "2 px pale blue line, soft shadow", line: 2, color: "#BFE3FF", filter: "drop-shadow(0 1px 2px rgb(0 0 0 / 0.55))" },
} as const satisfies Record<string, { name: string; note: string; line: number; color: string; filter?: string; under?: { width: number; color: string } }>;
export type RingLook = keyof typeof RING_LOOKS;
const LEN = GAP; // room the ring takes beyond the artwork, for the wording below
const HOLD_MS = 1000;
/** Checking stays on screen at least this long, so it reads as a step (Victor: "increase time of checking item"). */
const MIN_CHECK_MS = 3200;
const DIM = 0.35;
/** "Aligning…" (the keystone being minted) stays on screen at least this long once sign-in has closed (Victor: 2 s). */
const MIN_ALIGN_MS = 2000;
/** How far the artwork shrinks at the end of a hold (Victor: "make the reduction more noticeable"). */
const HOLD_SCALE = 0.86;
/** Height of the artwork's hop while it waits for the tap to sign in, px. */
const BOUNCE_PX = 6;

/** The Privy sign-in sheet is still on screen. */
const signInOpen = () => typeof document !== "undefined" && !!document.getElementById("privy-modal-content");

/** A rounded rect GAP outside the artwork, starting at top centre, clockwise. */
function ring(w: number, h: number, radius: number): string {
  const r = Math.min(radius + GAP, (w + 2 * GAP) / 2, (h + 2 * GAP) / 2);
  const x0 = -GAP, y0 = -GAP, x1 = w + GAP, y1 = h + GAP;
  return `M ${w / 2} ${y0} H ${x1 - r} A ${r} ${r} 0 0 1 ${x1} ${y0 + r} V ${y1 - r} A ${r} ${r} 0 0 1 ${x1 - r} ${y1} H ${x0 + r} A ${r} ${r} 0 0 1 ${x0} ${y1 - r} V ${y0 + r} A ${r} ${r} 0 0 1 ${x0 + r} ${y0} Z`;
}

export default function Dial({
  stage,
  failedStep,
  message,
  alignMessage = "Aligning…",
  look = "keyline",
  label,
  radius = 0,
  style,
  onActivate,
  onEnter,
  children,
}: {
  stage: OrbStage;
  /** Which step failed, if one did: 0 the item (tap failed or revoked), 2 the keystone (forging failed). The ring turns red and `message` says what to do. */
  failedStep?: 0 | 1 | 2;
  /** The words on the artwork's bottom edge. */
  message?: string;
  /** Shown while "Aligning…" is held on screen after the real step has moved on. */
  alignMessage?: string;
  /** How the ring is drawn (RING_LOOKS); the live claim screen uses "keyline". */
  look?: RingLook;
  /** Accessible name when the artwork is a button (sign in, or enter). */
  label: string;
  /** The artwork's corner radius, px, so the ring follows it. */
  radius?: number;
  /** Width and position of the artwork frame (Customize → Keystone). */
  style?: CSSProperties;
  onActivate?: () => void;
  onEnter?: () => void;
  /** The artwork. */
  children: ReactNode;
}) {
  const reduced = useReducedMotion() ?? false;
  const failed = failedStep !== undefined;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const d = useMemo(() => (size.w ? ring(size.w, size.h, radius) : ""), [size.w, size.h, radius]);

  // "Checking item…" stays at least MIN_CHECK_MS. After a claim, "Aligning…"
  // waits for the sign-in sheet to close, then stays at least MIN_ALIGN_MS,
  // even when the mint is instant or they already held the keystone.
  const [shown, setShownState] = useState<OrbStage>(stage);
  const shownRef = useRef<OrbStage>(stage);
  const setShown = (s: OrbStage) => { shownRef.current = s; setShownState(s); };
  const checkStart = useRef(0);
  const alignStart = useRef(0);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const later = (ms: number, fn: () => void) => { t = setTimeout(() => { if (!cancelled) fn(); }, ms); };
    const stop = () => { cancelled = true; clearTimeout(t); };
    const was = shownRef.current;
    if (stage === "aligning") { checkStart.current = Date.now(); setShown(stage); return; }
    if (was === "aligning") {
      const wait = MIN_CHECK_MS - (Date.now() - checkStart.current);
      if (wait > 0) { later(wait, () => setShown(stage)); return stop; }
    }
    const claiming = was === "ready" || was === "signing" || was === "forging";
    if ((stage === "forging" || stage === "enter") && claiming && !reduced) {
      let polls = 0;
      const go = () => {
        if (signInOpen() && polls++ < 40) return later(100, go);
        if (shownRef.current !== "forging") { alignStart.current = Date.now(); setShown("forging"); }
        if (stage === "enter") later(Math.max(0, MIN_ALIGN_MS - (Date.now() - alignStart.current)), () => setShown("enter"));
      };
      go();
    } else setShown(stage);
    return stop;
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Press and hold.
  const p = useMotionValue(0);
  const [hv, setHv] = useState(0);
  useEffect(() => p.on("change", setHv), [p]);
  const ctl = useRef<ReturnType<typeof animate> | null>(null);
  const done = useRef(false);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (shown === "enter") return;
    ctl.current?.stop(); p.set(0); done.current = false; setOpening(false);
  }, [shown, p]);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    setOpening(true);
    setTimeout(() => onEnter?.(), reduced ? 0 : 380);
  };
  const start = () => {
    if (reduced) return finish();
    ctl.current?.stop();
    ctl.current = animate(p, 1, { duration: (HOLD_MS / 1000) * (1 - p.get()), ease: "linear", onComplete: finish });
  };
  const cancel = () => {
    if (done.current) return;
    ctl.current?.stop();
    ctl.current = animate(p, 0, { type: "spring", visualDuration: 0.3, bounce: 0 });
  };
  const press = useTransform(p, [0, 1], [1, HOLD_SCALE]);

  const L: { line: number; color: string; filter?: string; under?: { width: number; color: string } } = RING_LOOKS[look];
  const waiting = shown === "aligning" || shown === "signing" || shown === "forging";
  const tapNow = shown === "ready" || shown === "enter";
  const breathe = tapNow && !reduced && hv === 0;
  // Tap to sign in: the artwork hops lightly, inviting the tap.
  const bounce = shown === "ready" && !failed && !reduced;

  return (
    <motion.div
      className="relative mx-auto"
      style={{ ...style, scale: press }}
      animate={
        opening && !reduced
          ? { scale: 1.06, opacity: 0.6, y: 0 }
          : bounce
            ? { y: [0, -BOUNCE_PX, 0, -BOUNCE_PX * 0.35, 0], transition: { duration: 0.9, times: [0, 0.3, 0.6, 0.8, 1], ease: "easeInOut", repeat: Infinity, repeatDelay: 1.1 } }
            : { y: 0 }
      }
      transition={{ duration: 0.38, ease: [0.4, 0, 0.2, 1] }}
    >
      <div ref={box}>{children}</div>
      <motion.svg
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        style={{ filter: L.filter }}
        width={size.w}
        height={size.h}
        animate={breathe ? { opacity: [0.5, 1, 0.5] } : { opacity: 1 }}
        transition={breathe ? { duration: 1.4, repeat: Infinity } : { duration: 0.2 }}
      >
        {d && (
          <>
            {/* A dark band under the ring, for looks that have one. */}
            {L.under && (
              <motion.path d={d} fill="none" strokeWidth={L.under.width} stroke={L.under.color} initial={false}
                animate={{ opacity: shown === "idle" ? 0.6 : 1 }} transition={{ duration: 0.2 }} />
            )}
            {/* The ring itself. */}
            <motion.path d={d} fill="none" strokeWidth={L.line} stroke={failed ? "#F0A595" : L.color} initial={false}
              animate={{ opacity: failed ? 0.85 : shown === "idle" ? DIM : shown === "enter" && hv > 0 ? 0.45 : waiting && !reduced ? 0.6 : 0.95 }}
              transition={{ duration: 0.2 }} />
            {/* Waiting: a brighter stretch of light circles the ring. */}
            {waiting && !failed && !reduced && (
              <motion.path d={d} fill="none" strokeWidth={L.line} stroke={L.color} strokeLinecap="round" pathLength={1} strokeDasharray="0.22 0.78"
                initial={{ strokeDashoffset: 0 }} animate={{ strokeDashoffset: -1 }} transition={{ duration: 1.6, ease: "linear", repeat: Infinity }} />
            )}
            {/* Holding: the ring fills clockwise from the top. */}
            {shown === "enter" && hv > 0 && (
              <path d={d} fill="none" strokeWidth={L.line} stroke={L.color} strokeLinecap="round" pathLength={1} strokeDasharray={`${hv} 1`} />
            )}
          </>
        )}
      </motion.svg>
      {/* Wording only, on the artwork's bottom edge. The role="status" line in PlateClaim announces it. */}
      <p aria-hidden="true" className="pointer-events-none absolute inset-x-0 text-center text-[13px] font-medium leading-snug" style={{ top: size.h + GAP + LEN + 4, color: failed ? "#F0A595" : "#FFFFFF" }}>
        {shown === "forging" && stage !== "forging" && !failed ? alignMessage : message}
      </p>
      {shown === "ready" && (
        <button type="button" onClick={onActivate} aria-label={label}
          className="absolute inset-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white" style={{ borderRadius: radius }} />
      )}
      {shown === "enter" && (
        <button
          type="button"
          aria-label={reduced ? label : `${label}: press and hold`}
          onPointerDown={start}
          onPointerUp={cancel}
          onPointerLeave={cancel}
          onPointerCancel={cancel}
          onContextMenu={(e: MouseEvent) => e.preventDefault()}
          onKeyDown={(e: KeyboardEvent) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); start(); } }}
          onKeyUp={(e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") cancel(); }}
          className="absolute inset-0 cursor-pointer touch-none select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          style={{ borderRadius: radius }}
        />
      )}
    </motion.div>
  );
}
