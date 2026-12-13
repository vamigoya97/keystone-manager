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
import StatusBand from "./StatusBand";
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
 * the middle shows its background behind. Only the middle icon opens its operator's
 * keystones; tapping another brings it to the middle.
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
  const icons = useRef<(HTMLElement | null)[]>([]);
  const placed = useRef(false);
  const centre = (i: number, behavior: ScrollBehavior) => {
    const el = row.current;
    const icon = icons.current[i];
    if (el && icon) el.scrollTo({ left: icon.offsetLeft + icon.offsetWidth / 2 - el.clientWidth / 2, behavior });
  };
  useEffect(() => {
    if (!ready || placed.current || !row.current) return;
    placed.current = true;
    centre(index, "instant");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, ready]);

  // The icon nearest the row's middle is the picked one (measured, so sizes and spacers can change).
  function onRowScroll() {
    const el = row.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let at = 0;
    let best = Infinity;
    icons.current.forEach((icon, i) => {
      if (!icon) return;
      const d = Math.abs(icon.offsetLeft + icon.offsetWidth / 2 - mid);
      if (d < best) {
        best = d;
        at = i;
      }
    });
    if (groups[at] && groups[at].operator.id !== current?.operator.id) setPickedId(groups[at].operator.id);
  }

  return (
    <div className={`relative isolate flex ${contained ? "min-h-full" : "min-h-[100dvh]"} flex-col bg-[var(--p-page)] text-[var(--p-ink)] [font-family:var(--font-plate),system-ui,sans-serif]`} style={{ ...PLATE, ...(style.backgroundColor ? {} : ON_DARK), "--p-page": "#0E0E0E", ...pageColors({ color: style.backgroundColor, text: style.textColor, media: !!media, opacity: style.opacity, dark: true }), ...(contained ? { containerType: "size" } : {}) } as React.CSSProperties}>
      <MemberBackground key={media?.src} media={media} saturation={style.saturation} opacity={style.opacity} dim={style.dim} />
      <StatusBand contained={contained} />
      <h1 className="sr-only">Operators</h1>
      {!ready ? (
        <div className="mx-auto w-full max-w-3xl px-5 pt-6">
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
              className="relative flex snap-x snap-mandatory items-center overflow-x-auto overscroll-x-contain py-4 [scrollbar-width:none] [touch-action:pan-x] [&::-webkit-scrollbar]:hidden"
            >
              {/* Spacers either side (not padding, which Safari drops at the end) let the first and last icons reach the middle. */}
              <span aria-hidden className="shrink-0" style={{ width: `calc(50% - ${SLOT / 2}px)` }} />
              {groups.map(({ operator, active }, i) => {
                const on = i === index;
                const s = menuStyle(operator.appearance?.menuStyle);
                const icon = (
                  // The operator's icon look (Appearance): corner radius, border and shadow.
                  <span
                    className={`flex items-center justify-center overflow-hidden bg-white/10 transition-[width,height,opacity] duration-200 ease-out motion-reduce:transition-none ${on ? "text-[24px] opacity-100" : "text-[18px] opacity-60"}`}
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
                );
                const slot = "relative grid shrink-0 snap-center place-items-center text-inherit hover:no-underline focus-visible:outline-offset-2";
                // Only the middle icon opens its operator, and only it carries the tap cue.
                return on ? (
                  <Link
                    key={operator.id}
                    ref={(el) => { icons.current[i] = el; }}
                    href={`/ko/${encodeURIComponent(operator.id)}`}
                    aria-label={`${operator.name}, ${active.length} keystone${active.length === 1 ? "" : "s"}`}
                    onClick={(e) => { e.currentTarget.dataset.tapCueStopped = "true"; }}
                    className={`tap-cue ${slot}`}
                    style={{ width: SLOT, height: SLOT }}
                  >
                    {icon}
                  </Link>
                ) : (
                  <button
                    key={operator.id}
                    ref={(el) => { icons.current[i] = el; }}
                    type="button"
                    aria-label={`Show ${operator.name}`}
                    onClick={() => centre(i, "smooth")}
                    className={slot}
                    style={{ width: SLOT, height: SLOT }}
                  >
                    {icon}
                  </button>
                );
              })}
              <span aria-hidden className="shrink-0" style={{ width: `calc(50% - ${SLOT / 2}px)` }} />
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
