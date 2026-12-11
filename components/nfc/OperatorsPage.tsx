"use client";

import GlowBars from "@/components/GlowBars";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePrivy } from "@privy-io/react-auth";
import type { ThemeMedia } from "@/lib/keystones";
import { signIn } from "@/lib/signIn";
import { groupOperators, useKeystones, type MemberKeystone } from "./member";
import { ON_DARK, PLATE, pageColors } from "./plate";
import { MediaView } from "./themed";
import MemberBackground from "./MemberBackground";
import { borderCss, iconShadow, menuStyle } from "@/lib/appearance";

export default function OperatorsPage({ background, selected }: { background?: ThemeMedia; selected?: string }) {
  const { ready, authenticated, login } = usePrivy();
  const { keystones, error } = useKeystones();
  return <OperatorsView background={background} selected={selected} keystones={keystones ?? []} state={!ready || (authenticated && keystones === null && !error) ? "loading" : authenticated ? "ready" : "signed-out"} error={error} onSignIn={() => signIn(login, "member")} />;
}

/** Round icon sizes in the row (px): the operator in the middle, and the others. */
const ICON_ON = 72;
const ICON_OFF = 52;
/** Each icon's slot in the row (px); the middle one grows inside it. */
const SLOT = 80;

/**
 * Same view in the member site and the development lab. No public operator directory.
 * The operators' round icons in a row at the bottom: scroll it sideways and the one in
 * the middle shows its background behind; tap an icon to open that operator's keystones.
 */
export function OperatorsView({ keystones, background, selected, state, error, onSignIn, contained = false }: { keystones: MemberKeystone[]; background?: ThemeMedia; /** Operator id to open on, e.g. when coming back from its page. */ selected?: string; state: "ready" | "loading" | "signed-out"; error?: string | null; onSignIn?: () => void; contained?: boolean }) {
  const groups = groupOperators(keystones).filter((g) => g.active.length > 0);
  // Kept as an id, not an index: keystones load after the first render.
  const [pickedId, setPickedId] = useState(selected);
  const current = groups.find((g) => g.operator.id === pickedId) ?? groups[0];
  const ready = state === "ready" && !error && groups.length > 0;
  const look = ready ? current?.operator.appearance : undefined;
  // Operators has its own background when the operator set one; otherwise their My Keystones one.
  const media = look?.menuBackground ?? look?.background ?? background;
  const style = menuStyle(look?.menuStyle);
  const index = Math.max(0, groups.findIndex((g) => g.operator.id === current?.operator.id));

  // The row scrolls with one icon in the middle: that one is picked. It opens centred on
  // the picked operator (e.g. coming back from its page).
  const row = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  useEffect(() => {
    const el = row.current;
    if (!el || !ready || placed.current) return;
    placed.current = true;
    el.scrollTo({ left: index * SLOT, behavior: "instant" });
  }, [index, ready]);

  function onRowScroll(e: React.UIEvent<HTMLDivElement>) {
    const at = Math.min(groups.length - 1, Math.max(0, Math.round(e.currentTarget.scrollLeft / SLOT)));
    if (groups[at] && groups[at].operator.id !== current?.operator.id) setPickedId(groups[at].operator.id);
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
          {/* The picked operator's background fills the screen above the row. */}
          <div className="flex-1" />
          <nav aria-label="Operators" className="pb-[max(44px,calc(env(safe-area-inset-bottom)+28px))]">
            <div
              ref={row}
              onScroll={onRowScroll}
              className="flex snap-x snap-mandatory items-center overflow-x-auto overscroll-x-contain py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              // Room either side so the first and last icons can reach the middle.
              style={{ paddingInline: `calc(50% - ${SLOT / 2}px)` }}
            >
              {groups.map(({ operator, active }, i) => {
                const on = i === index;
                const s = menuStyle(operator.appearance?.menuStyle);
                return (
                  <Link
                    key={operator.id}
                    href={`/ko/${encodeURIComponent(operator.id)}`}
                    aria-label={`${operator.name}, ${active.length} keystone${active.length === 1 ? "" : "s"}`}
                    aria-current={on ? "true" : undefined}
                    // Keyboard: focusing an icon brings it to the middle (and its background with it).
                    onFocus={(e) => e.currentTarget.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" })}
                    onClick={(e) => { e.currentTarget.dataset.tapCueStopped = "true"; }}
                    className="tap-cue relative grid shrink-0 snap-center place-items-center text-inherit hover:no-underline focus-visible:outline-offset-2"
                    style={{ width: SLOT, height: SLOT, animationDelay: `${(i % 4) * 0.4}s` }}
                  >
                    {/* The operator's icon look (Appearance): corner radius, border and shadow. */}
                    <span
                      className={`flex items-center justify-center overflow-hidden bg-white/10 transition-[width,height,opacity] duration-200 ease-out motion-reduce:transition-none ${on ? "text-[24px] opacity-100" : "text-[18px] opacity-70"}`}
                      style={{
                        width: on ? ICON_ON : ICON_OFF,
                        height: on ? ICON_ON : ICON_OFF,
                        borderRadius: `${s.iconRadius}%`,
                        border: borderCss(s.iconBorderWidth, s.iconBorderColor),
                        boxShadow: iconShadow(s.iconShadow, 0.35),
                      }}
                    >
                      {operator.appearance?.icon ? <MediaView media={operator.appearance.icon} className="h-full w-full object-cover" /> : operator.name.charAt(0).toUpperCase()}
                    </span>
                  </Link>
                );
              })}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
