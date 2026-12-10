"use client";

import GlowBars from "@/components/GlowBars";
import { useRef, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { usePrivy } from "@privy-io/react-auth";
import type { ThemeMedia } from "@/lib/keystones";
import { signIn } from "@/lib/signIn";
import { groupOperators, useKeystones, type MemberKeystone } from "./member";
import { ON_DARK, PLATE, pageColors } from "./plate";
import { MediaView } from "./themed";
import MemberBackground from "./MemberBackground";
import { STYLE_LIMITS, shiftCss, borderCss, iconShadow, menuStyle } from "@/lib/appearance";

export default function OperatorsPage({ background, selected }: { background?: ThemeMedia; selected?: string }) {
  const { ready, authenticated, login } = usePrivy();
  const { keystones, error } = useKeystones();
  return <OperatorsView background={background} selected={selected} keystones={keystones ?? []} state={!ready || (authenticated && keystones === null && !error) ? "loading" : authenticated ? "ready" : "signed-out"} error={error} onSignIn={() => signIn(login, "member")} />;
}

/**
 * Same view in the member site and the development lab. No public operator directory.
 * One operator at a time, large, over its own background; the row below switches.
 */
export function OperatorsView({ keystones, background, selected, state, error, onSignIn, contained = false }: { keystones: MemberKeystone[]; background?: ThemeMedia; /** Operator id to open on, e.g. when coming back from its page. */ selected?: string; state: "ready" | "loading" | "signed-out"; error?: string | null; onSignIn?: () => void; contained?: boolean }) {
  const groups = groupOperators(keystones).filter((g) => g.active.length > 0);
  // Kept as an id, not an index: keystones load after the first render.
  const [pickedId, setPickedId] = useState(selected);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = groups.find((g) => g.operator.id === pickedId) ?? groups[0];
  const ready = state === "ready" && !error && groups.length > 0;
  const look = ready ? current?.operator.appearance : undefined;
  // Operators has its own background when the operator set one; otherwise their My Keystones one.
  const media = look?.menuBackground ?? look?.background ?? background;
  const style = menuStyle(look?.menuStyle);
  // Scales with the phone like the standard 232px icon (60vw), so small screens keep the same proportions.
  // Position shift: % of the screen, or of the frame when contained (lab previews).
  const iconShift = shiftCss(style.iconX, style.iconY, contained ? "1cqw" : "1vw", contained ? "1cqh" : "1dvh");
  const iconWidth = `min(${style.iconSize}px, ${Math.min(86, (style.iconSize / STYLE_LIMITS.iconSize.standard) * 60).toFixed(1)}vw)`;

  function pick(i: number) {
    const next = (i + groups.length) % groups.length;
    setPickedId(groups[next].operator.id);
    tabs.current[next]?.focus();
  }

  return (
    <div className={`relative isolate flex ${contained ? "min-h-full" : "min-h-[100dvh]"} flex-col bg-[var(--p-page)] text-[var(--p-ink)] [font-family:var(--font-plate),system-ui,sans-serif]`} style={{ ...PLATE, ...(style.backgroundColor ? {} : ON_DARK), "--p-page": "#0E0E0E", ...pageColors({ color: style.backgroundColor, text: style.textColor, media: !!media, opacity: style.opacity, dark: true }), ...(contained ? { containerType: "size" } : {}) } as React.CSSProperties}>
      <MemberBackground key={media?.src} media={media} saturation={style.saturation} opacity={style.opacity} dim={style.dim} />
      <h1 className="sr-only">Operators</h1>
      {!ready ? (
        <div className="mx-auto w-full max-w-3xl px-5 pt-[max(24px,calc(env(safe-area-inset-top)+12px))]">
          {state === "signed-out" ? <button className="mt-8 border border-current px-5 py-3" onClick={onSignIn}>Sign in</button> : error ? <p role="alert" className="mt-8">{error}</p> : state === "loading" ? <div className="flex min-h-[70dvh] items-center justify-center"><GlowBars size="lg" /></div> : <p className="mt-8 text-[15px]">Secure a keystone to see its operator here.</p>}
        </div>
      ) : (
        <>
          <div id="operator-focus" role={groups.length > 1 ? "tabpanel" : undefined} className="flex flex-1 flex-col items-center justify-center gap-6 px-5 pt-[max(40px,calc(env(safe-area-inset-top)+24px))]">
            <Link href={`/ko/${encodeURIComponent(current.operator.id)}`} aria-label={`${current.operator.name}, ${current.active.length} keystone${current.active.length === 1 ? "" : "s"}`} className="tap-bump group block text-inherit hover:no-underline focus-visible:outline-offset-4" style={{ borderRadius: `${style.iconRadius}%`, translate: iconShift }}>
              {/* Springs in when the operator changes; lifts on hover, presses on tap. The CSS bump runs on the link around it. */}
              <motion.span
                key={current.operator.id}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                transition={{ type: "spring", visualDuration: 0.35, bounce: 0.25 }}
                className="flex aspect-square items-center justify-center overflow-hidden bg-white/5 text-[56px]"
                style={{ width: iconWidth, borderRadius: `${style.iconRadius}%`, border: borderCss(style.iconBorderWidth, style.iconBorderColor), boxShadow: iconShadow(style.iconShadow) }}
              >
                {current.operator.appearance?.icon ? <MediaView media={current.operator.appearance.icon} className="h-full w-full object-cover" /> : current.operator.name.charAt(0).toUpperCase()}
              </motion.span>
            </Link>
          </div>
          {groups.length > 1 && (
            <div role="tablist" aria-label="Operators" className="flex items-center justify-center gap-[10px] px-5 pb-[max(44px,calc(env(safe-area-inset-bottom)+28px))]">
              {groups.map(({ operator }, i) => {
                const selected = operator.id === current.operator.id;
                return (
                  <button
                    key={operator.id}
                    ref={(el) => { tabs.current[i] = el; }}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls="operator-focus"
                    aria-label={operator.name}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setPickedId(operator.id)}
                    onKeyDown={(e) => { if (e.key === "ArrowRight") pick(i + 1); else if (e.key === "ArrowLeft") pick(i - 1); }}
                    className={`grid size-[72px] place-items-center rounded-full transition-opacity focus-visible:outline-offset-2 ${selected ? "opacity-100" : "opacity-60 hover:opacity-90"}`}
                  >
                    {/* The selected operator shows larger instead of ringed. */}
                    <span style={{ borderRadius: `${menuStyle(operator.appearance?.menuStyle).iconRadius}%` }} className={`flex items-center justify-center overflow-hidden bg-white/10 text-[20px] shadow-[0_2px_6px_rgba(0,0,0,0.35),0_10px_24px_-6px_rgba(0,0,0,0.6)] transition-[width,height] duration-200 ease-out motion-reduce:transition-none ${selected ? "size-[68px]" : "size-[48px]"}`}>
                      {operator.appearance?.icon ? <MediaView media={operator.appearance.icon} className="h-full w-full object-cover" /> : operator.name.charAt(0).toUpperCase()}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
