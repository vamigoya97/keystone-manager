"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import type { OrbStage } from "./KeystoneOrb";

/**
 * Fine dial (design lab trial; research doc, Track A, A-R2 "Ring"): 96 hairline
 * ticks hugging the keystone's artwork in three clockwise groups, one per real
 * step: item checked, signed in, keystone aligned (minted). The artwork itself
 * is the button: tap it to sign in, hold it to enter. One plain line of wording
 * sits on the artwork's bottom edge. PlateClaim shows it with control="dial".
 *
 *   idle     → every tick dim (no tap yet, or the tap failed)
 *   aligning → the whole ring lit, a brighter wave circling it, while the chip is checked
 *   ready    → the whole ring lit and breathing: tap the artwork
 *   signing  → the whole ring lit, the wave circling, while sign-in is open
 *   forging  → the whole ring lit, the wave circling, while the keystone is minted
 *   enter    → every tick lit: hold the artwork; ticks light clockwise as you hold
 *
 * Rules (Victor, 2026-12-11): ticks 2 px off the artwork's edge, about 5 px
 * long, no glow, nothing beyond them; wording only, no chips or panels.
 * Under reduced motion nothing loops and one press enters.
 */

const COUNT = 96;
const GAP = 2; // px between the artwork's edge and the ticks
const LEN = 5; // tick length, px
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

type Tick = { x1: number; y1: number; x2: number; y2: number; g: 0 | 1 | 2; rank: number; cw: number };

/** Ticks along a rounded rect of the artwork's size, starting at top centre, clockwise. */
function layout(w: number, h: number, radius: number): Tick[] {
  const r = Math.min(radius + GAP, w / 2, h / 2);
  const x0 = -GAP, y0 = -GAP, x1 = w + GAP, y1 = h + GAP;
  const sw = x1 - x0 - 2 * r, sh = y1 - y0 - 2 * r, q = (Math.PI * r) / 2;
  const segs: [number, (u: number) => [number, number, number, number]][] = [
    [sw / 2, (u) => [(x0 + x1) / 2 + u, y0, 0, -1]],
    [q, (u) => { const a = -Math.PI / 2 + u / r; return [x1 - r + r * Math.cos(a), y0 + r + r * Math.sin(a), Math.cos(a), Math.sin(a)]; }],
    [sh, (u) => [x1, y0 + r + u, 1, 0]],
    [q, (u) => { const a = u / r; return [x1 - r + r * Math.cos(a), y1 - r + r * Math.sin(a), Math.cos(a), Math.sin(a)]; }],
    [sw, (u) => [x1 - r - u, y1, 0, 1]],
    [q, (u) => { const a = Math.PI / 2 + u / r; return [x0 + r + r * Math.cos(a), y1 - r + r * Math.sin(a), Math.cos(a), Math.sin(a)]; }],
    [sh, (u) => [x0, y1 - r - u, -1, 0]],
    [q, (u) => { const a = Math.PI + u / r; return [x0 + r + r * Math.cos(a), y0 + r + r * Math.sin(a), Math.cos(a), Math.sin(a)]; }],
    [sw / 2, (u) => [x0 + r + u, y0, 0, -1]],
  ];
  const per = segs.reduce((a, [l]) => a + l, 0);
  const at = (d: number) => { let left = d; for (const [l, f] of segs) { if (left <= l) return f(left); left -= l; } return segs[0][1](0); };
  const third = COUNT / 3;
  return Array.from({ length: COUNT }, (_, k) => k)
    // A gap between groups: drop the first and last tick of each third.
    .filter((k) => k % third !== 0 && k % third !== third - 1)
    .map((k) => {
      const [x, y, nx, ny] = at((k / COUNT) * per);
      const g = Math.min(2, Math.floor(k / third)) as 0 | 1 | 2;
      return { x1: x, y1: y, x2: x + nx * LEN, y2: y + ny * LEN, g, rank: ((k % third) - 1) / (third - 3), cw: k / COUNT };
    });
}

export default function FineDial({
  stage,
  failedStep,
  message,
  alignMessage = "Aligning…",
  label,
  radius = 0,
  style,
  onActivate,
  onEnter,
  children,
}: {
  stage: OrbStage;
  /** Which step failed, if one did: 0 the item (tap failed or revoked), 2 the keystone (forging failed). That group turns red and `message` says what to do. */
  failedStep?: 0 | 1 | 2;
  /** The words on the artwork's bottom edge. */
  message?: string;
  /** Shown while "Aligning…" is held on screen after the real step has moved on. */
  alignMessage?: string;
  /** Accessible name when the artwork is a button (sign in, or enter). */
  label: string;
  /** The artwork's corner radius, px, so the ticks follow it. */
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
  const ticks = useMemo(() => (size.w ? layout(size.w, size.h, radius) : []), [size.w, size.h, radius]);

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

  const lit = [
    ["ready", "signing", "forging", "enter", "vault"].includes(shown) && failedStep !== 0,
    ["forging", "enter", "vault"].includes(shown),
    ["enter", "vault"].includes(shown),
  ];
  const running = shown === "aligning" ? 0 : shown === "signing" ? 1 : shown === "forging" ? 2 : -1;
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
        width={size.w}
        height={size.h}
        animate={breathe ? { opacity: [0.5, 1, 0.5] } : { opacity: 1 }}
        transition={breathe ? { duration: 1.4, repeat: Infinity } : { duration: 0.2 }}
      >
        {ticks.map((t, i) => {
          let o: number | number[] = DIM;
          let tr: object = { duration: 0.15 };
          if (failed) o = t.g === failedStep ? 0.85 : t.g < failedStep! ? 0.95 : 0.25;
          else if (shown === "enter") o = hv > 0 ? (t.cw <= hv ? 1 : 0.55) : 0.95;
          // Tap to sign in: the whole ring is lit (and breathes).
          else if (shown === "ready") o = 0.95;
          // Waiting (checking, signing in, aligning): the whole ring is lit, with a brighter wave travelling clockwise around it.
          else if (running >= 0 && !reduced) { o = [0.7, 1, 0.7]; tr = { duration: 0.9, repeat: Infinity, repeatDelay: 0.3, delay: t.cw * 1.2 }; }
          else if (running >= 0) o = 0.95;
          else if (lit[t.g]) o = 0.95;
          return (
            <motion.line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={failed && t.g === failedStep ? "#F0A595" : "#FFFFFF"} strokeWidth={1.6} strokeLinecap="round"
              initial={false} animate={{ opacity: o }} transition={tr} />
          );
        })}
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
