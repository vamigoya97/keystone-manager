"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "motion/react";
import type { OrbStage } from "./KeystoneOrb";
import { useArchTuning } from "./archTuning";

/**
 * Arch claim control, "Frost" (see the research doc, Track A, A-ALT): the live
 * claim control on the claim screen (PlateClaim's default control; "orb" keeps
 * the earlier orb for comparison in the lab). It follows the orb's stages:
 *
 *   idle     → loose, faint stones (no tap yet, or the tap failed)
 *   aligning,
 *   ready    → one step (the chip check is too quick to see on its own): stones
 *              drop into an arch from the springers up, a light runs up them, and
 *              the keystone hovers above its gap: tap to secure (or retry)
 *   signing  → the keystone dims while sign-in is open
 *   forging  → the keystone drops and locks; light runs down from the crown
 *   enter    → the doorway darkens: press and hold it for 1 s; the stones part,
 *              opening gaps between them, and light fills the doorway, then the vault
 *
 * Monochrome frosted stones with a white border each, piers included, on a
 * plate of the same glass as the Privy sheet (app/globals.css), so it reads
 * over any operator media. Sizes and timings live in ./archTuning (ARCH_DEFAULTS),
 * which the lab's tuning panel can override live. Failure text
 * sits right below the arch. Under reduced motion every change is instant
 * and one press enters.
 */

const N = 9;
const KEY = 4;
const S = 50; // half-span of the opening, in drawing units
const T = 24; // stone depth
const PIER = 30; // springline to ground
/** The plate around the arch: at least this wide, and never resized between stages. */
const PLATE_MIN = 112;

type Pt = [number, number];
const intrados = (t: number): Pt => {
  const a = Math.PI * (1 - t);
  return [S * Math.cos(a), -S * Math.sin(a)];
};
const extrados = (t: number): Pt => {
  const a = Math.PI * (1 - t);
  return [(S + T) * Math.cos(a), -(S + T) * Math.sin(a)];
};
const path = (pts: Pt[]) => pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(" L");

/** Nine arch stones, then four pier stones (two a side), each with its centre for transforms. */
const STONES = (() => {
  const out: { d: string; mid: Pt; order: number; key: boolean }[] = [];
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const o = Array.from({ length: 7 }, (_, k) => extrados(t0 + ((t1 - t0) * k) / 6));
    const n = Array.from({ length: 7 }, (_, k) => intrados(t1 - ((t1 - t0) * k) / 6));
    const tm = (t0 + t1) / 2, a = intrados(tm), b = extrados(tm);
    out.push({ d: `M${path(o)} L${path(n)} Z`, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], order: Math.min(i, N - 1 - i) + 1, key: i === KEY });
  }
  const half = PIER / 2;
  for (const side of [-1, 1]) {
    const x0 = side * S, x1 = side * (S + T);
    out.push({ d: `M${path([[x0, 0], [x1, 0], [x1, half], [x0, half]])} Z`, mid: [(x0 + x1) / 2, half / 2], order: 0, key: false });
    out.push({ d: `M${path([[x0, half], [x1, half], [x1, PIER], [x0, PIER]])} Z`, mid: [(x0 + x1) / 2, half * 1.5], order: 0, key: false });
  }
  return out;
})();
const OPENING = `M${path(Array.from({ length: 41 }, (_, k) => intrados(k / 40)))} L${S} ${PIER} L${-S} ${PIER} Z`;
/** The drawing, with room on every side for stones parted `spread` units, so the plate never changes size. */
const viewBox = (spread: number) => {
  const m = 6 + spread;
  return { x: -(S + T) - m, y: -(S + T) - 30 - spread, w: 2 * (S + T) + 2 * m, h: S + T + 30 + spread + PIER + 6 };
};

const STONE = { fill: "rgba(255,255,255,0.18)", stroke: "rgba(255,255,255,0.92)", key: "#FFFFFF", keyStroke: "#151515" };

/** Which way a stone moves when the arch parts: out from the doorway's centre (piers straight out). */
const outward = (s: (typeof STONES)[number]): Pt => {
  if (s.order === 0) return [Math.sign(s.mid[0]), 0];
  const len = Math.hypot(s.mid[0], s.mid[1]);
  return [s.mid[0] / len, s.mid[1] / len];
};

/** One stone's offset while held: 0 at rest, `spread` along its outward line at full hold. */
function Parted({ p, s, spread, children }: { p: MotionValue<number>; s: (typeof STONES)[number]; spread: number; children: ReactNode }) {
  const [dx, dy] = outward(s);
  const x = useTransform(p, [0, 1], [0, dx * spread]);
  const y = useTransform(p, [0, 1], [0, dy * spread]);
  return <motion.g style={{ x, y }}>{children}</motion.g>;
}

/** The glass of the Privy sheet (app/globals.css, #privy-modal-content). */
const GLASS = {
  background: "rgb(20 20 20 / 0.55)",
  WebkitBackdropFilter: "blur(28px) saturate(1.5)",
  backdropFilter: "blur(28px) saturate(1.5)",
  border: "1px solid rgb(255 255 255 / 0.1)",
  boxShadow: "0 30px 80px -20px rgb(0 0 0 / 0.6)",
} as const;

export default function ArchClaim({
  stage: given,
  failed = false,
  message,
  seatingMessage,
  label,
  onActivate,
  onEnter,
}: {
  stage: OrbStage;
  /** The tap failed, was revoked, or forging failed: stones dim and `message` shows in the error colour. */
  failed?: boolean;
  /** The words under the arch (PlateClaim's status text). */
  message?: string;
  /** Shown instead of `message` while the keystone finishes seating ahead of the server. */
  seatingMessage?: string;
  /** Accessible name for the keystone button (secure or retry). */
  label: string;
  /** Tap the keystone: secure, or retry after an error. */
  onActivate?: () => void;
  /** The hold completed: open the vault. */
  onEnter?: () => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const k = useArchTuning();
  const VB = viewBox(k.spread);
  /** px per drawing unit: k.width is the closed arch with its usual margin. */
  const PX = k.width / (2 * (S + T) + 12);
  const sw = k.stroke / PX;
  const stage = useSeated(given, reduced, k.seatMs);
  const seating = stage !== given;
  const built = stage !== "idle" || failed;
  const placed = stage === "forging" || stage === "enter" || stage === "vault";
  const hovering = stage === "ready" || stage === "signing";
  // The tap-keystone step shows the aligning animation too: the two read as one step.
  const aligning = stage === "aligning" || stage === "ready";
  const [opening, setOpening] = useState(false);

  // Press and hold: one motion value from 0 to 1; released early it drains back.
  const p = useMotionValue(0);
  const ctl = useRef<ReturnType<typeof animate> | null>(null);
  const done = useRef(false);
  // Holding parts the stones (see Parted) and fills the doorway with light.
  const light = useTransform(p, [0, 1], [0, k.doorLight]);
  useEffect(() => {
    if (stage === "enter") return;
    ctl.current?.stop();
    p.set(0);
    done.current = false;
    setOpening(false);
  }, [stage, p]);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    setOpening(true);
    setTimeout(() => onEnter?.(), reduced ? 0 : 450);
  };
  const start = () => {
    if (reduced) return finish();
    ctl.current?.stop();
    ctl.current = animate(p, 1, { duration: (k.holdMs / 1000) * (1 - p.get()), ease: "linear", onComplete: finish });
  };
  const cancel = () => {
    if (done.current) return;
    ctl.current?.stop();
    ctl.current = animate(p, 0, { type: "spring", visualDuration: 0.3, bounce: 0 });
  };

  const instant = { duration: 0 } as const;
  const keyFill = stage === "ready" || placed ? STONE.key : STONE.fill;

  return (
    <div className="pointer-events-auto relative flex flex-col items-center rounded-[20px] px-3 pb-2.5 pt-3" style={{ ...GLASS, width: Math.max(PLATE_MIN, Math.ceil(VB.w * PX) + 24) }}>
      {/* The drawing has room for the parted stones, so the plate keeps one size from tap to vault. */}
      <div className="relative" style={{ width: VB.w * PX, height: VB.h * PX }}>
        <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          <defs>
            <clipPath id="ks-arch-open">
              <path d={OPENING} />
            </clipPath>
          </defs>

          {/* The doorway: darkens once the vault can be entered; holding fills it with light. */}
          <g clipPath="url(#ks-arch-open)">
            <motion.rect x={-S} y={-S} width={S * 2} height={S + PIER} fill="#000" initial={false} animate={{ opacity: stage === "enter" ? 0.62 : 0 }} transition={reduced ? instant : { duration: 0.5 }} />
            {stage === "enter" && <motion.rect x={-S} y={-S} width={S * 2} height={S + PIER} fill="#FFFFFF" style={{ opacity: opening ? 0.95 : light }} />}
          </g>

          {/* Every stone but the keystone: loose before the tap, dropping in from the springers up while aligning. */}
          {STONES.filter((s) => !s.key).map((s, i) => (
            <Parted key={i} p={p} s={s} spread={k.spread}>
            <motion.path
              d={s.d}
              fill={STONE.fill}
              stroke={STONE.stroke}
              strokeWidth={sw}
              strokeLinejoin="round"
              initial={false}
              animate={built ? { y: 0, rotate: 0, opacity: failed && stage === "idle" ? 0.4 : 1 } : { y: -k.dropHeight, rotate: 0, opacity: 0 }}
              style={{ transformOrigin: `${s.mid[0]}px ${s.mid[1]}px` }}
              transition={reduced ? instant : { type: "spring", visualDuration: k.dropDuration, bounce: k.dropBounce, delay: built ? s.order * k.dropStagger : 0 }}
            />
            </Parted>
          ))}

          {/* Aligning and tap keystone: a light runs up both sides. */}
          {aligning && !reduced &&
            STONES.filter((s) => !s.key && s.order > 0).map((s, i) => (
              <motion.path key={`a${i}`} d={s.d} fill="#FFFFFF" initial={{ opacity: 0 }} animate={{ opacity: [0, k.alignStrength, 0] }}
                transition={{ duration: k.alignLight, repeat: Infinity, delay: 0.5 + s.order * k.alignLight * 0.077, ease: "easeInOut" }} />
            ))}

          {/* Forging: once the keystone seats, light runs down from the crown. */}
          {stage === "forging" && !reduced &&
            STONES.map((s, i) => (
              <motion.path key={`f${i}`} d={s.d} fill="#FFFFFF" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.85, 0.15] }}
                transition={{ duration: k.forgeLight, delay: 0.4 + (s.order ? 6 - s.order : 6) * k.forgeLight * 0.078, repeat: Infinity, repeatDelay: k.forgeLight * 0.67 }} />
            ))}

          {/* The keystone. */}
          <Parted p={p} s={STONES[KEY]} spread={k.spread}>
          <motion.path
            d={STONES[KEY].d}
            fill={keyFill}
            stroke={stage === "ready" || placed ? STONE.keyStroke : STONE.stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
            initial={false}
            animate={
              !built ? { y: -22, opacity: 0.25 }
                : placed ? { y: 0, opacity: 1 }
                : hovering ? { y: reduced ? -16 : [-16, -16 - k.hoverLift, -16], opacity: stage === "signing" ? 0.6 : 1 }
                : { y: -16, opacity: failed ? 0.35 : 0.5 }
            }
            transition={
              reduced ? instant
                : placed ? { type: "spring", visualDuration: 0.35, bounce: 0.15 }
                : stage === "ready" ? { duration: k.hoverPeriod, repeat: Infinity, ease: "easeInOut" }
                : { duration: 0.4 }
            }
          />
          </Parted>
        </svg>
      </div>

        {stage === "ready" && (
          <button
            type="button"
            onClick={onActivate}
            aria-label={label}
            className="absolute inset-0 rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          />
        )}
        {stage === "enter" && (
          <motion.button
            type="button"
            aria-label={reduced ? `${label}: press to enter` : `${label}: press and hold`}
            onPointerDown={start}
            onPointerUp={cancel}
            onPointerLeave={cancel}
            onPointerCancel={cancel}
            onContextMenu={(e: MouseEvent) => e.preventDefault()}
            onKeyDown={(e: KeyboardEvent) => {
              if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); start(); }
            }}
            onKeyUp={(e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") cancel(); }}
            className="absolute inset-0 touch-none select-none rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          />
        )}

      {/* Right below the arch. The role="status" line in PlateClaim announces it, so this copy is hidden from screen readers. */}
      <p aria-hidden="true" className="mt-2 line-clamp-2 w-full overflow-hidden text-center leading-snug" style={{ fontSize: k.textSize, height: k.textSize * 1.375 * 2 + 1, color: failed ? "#F0A595" : "rgb(255 255 255 / 0.78)", fontWeight: failed ? 500 : 400 }}>
        {seating ? seatingMessage ?? message : message}
      </p>
    </div>
  );
}

/**
 * The stage to draw. After sign-in, "enter" waits until the keystone has been
 * seating ("forging") for `seatMs`, so the arch visibly closes even when the
 * server answers at once (a returning holder has nothing to mint). Opening the
 * screen already able to enter, or under reduced motion, shows "enter" at once.
 */
function useSeated(stage: OrbStage, reduced: boolean, seatMs: number): OrbStage {
  const [shown, setShown] = useState(stage);
  const since = useRef(0);
  useEffect(() => {
    if (stage === "forging" && shown !== "forging") since.current = Date.now();
    if (stage !== "enter" || reduced || !["signing", "ready", "forging"].includes(shown)) return setShown(stage);
    if (shown !== "forging") {
      since.current = Date.now();
      setShown("forging");
    }
    const t = setTimeout(() => setShown("enter"), Math.max(0, seatMs - (Date.now() - since.current)));
    return () => clearTimeout(t);
    // `shown` is read, not watched: only a new stage restarts this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, reduced]);
  return shown;
}
