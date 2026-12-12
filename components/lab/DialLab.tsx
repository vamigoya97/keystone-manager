"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { GalleryItem, PublicKeystone } from "@/lib/keystones";
import type { AccessStatus } from "@/lib/useAccess";
import PhonePreview from "@/components/admin/PhonePreview";
import { PlateClaim, PlateVault, type ClaimAccess, type MintPhase } from "@/components/nfc/plate";
import { RING_LOOKS, type RingLook } from "@/components/nfc/Dial";
import TokenCard from "@/components/nfc/TokenCard";
import { RING_STYLES, keystonesStyle, ringCss, type KeystonesStyle } from "@/lib/appearance";

/** Suggested My Keystones dials; each is a set of Customize → My Keystones → Dial values. */
const HOME_RINGS: { name: string; note: string; look: KeystonesStyle }[] = [
  { name: "Hug + light halo", note: "Standard: on the edge with a faint white halo, 45%", look: {} },
  { name: "Hairline", note: "1 px white at 30%, 2 px off the edge", look: { ringStyle: "line", ringOpacity: 30, ringGap: 2 } },
  { name: "Hug", note: "On the edge itself, no halo: 0 px away, 45%", look: { ringStyle: "line" } },
  { name: "Quiet keyline", note: "The claim ring's look, faint: reads on light and dark art", look: { ringStyle: "keyline", ringOpacity: 35, ringGap: 2 } },
  { name: "Soft glow", note: "White line with a faint halo, 2 px off, 40%", look: { ringOpacity: 40, ringGap: 2 } },
  { name: "Gold foil", note: "Pale gold at 60%, 1 px off: for a premium set", look: { ringStyle: "line", ringColor: "#D9B878", ringOpacity: 60, ringGap: 1 } },
  { name: "Ink", note: "Near-black at 18%: for light pages, where white disappears", look: { ringStyle: "line", ringColor: "#161616", ringOpacity: 18, ringGap: 2 } },
  { name: "Lifted", note: "Line with a soft shadow, 3 px off: the card floats", look: { ringStyle: "shadow", ringOpacity: 25, ringGap: 3 } },
  { name: "None", note: "No dial; the artwork's own shadow only", look: { ringStyle: "none" } },
];

type State = { status: AccessStatus; access: ClaimAccess; phase: MintPhase; securing?: boolean; error?: string };
type Case = { id: string; title: string; note: string; state: State };

const CASES: Case[] = [
  { id: "no-tap", title: "No tap yet", note: "The ring dim", state: { status: "signed-out", access: null, phase: "idle" } },
  { id: "checking", title: "Checking item", note: "The ring lit, light circling it (held at least 5 s)", state: { status: "signed-out", access: "verifying", phase: "idle" } },
  { id: "ready", title: "Tap to sign in", note: "The ring lit and breathing: tap the artwork", state: { status: "signed-out", access: "chip", phase: "idle" } },
  { id: "signing", title: "Signing in", note: "Light circles the ring while Privy is open", state: { status: "signed-out", access: "chip", phase: "idle", securing: true } },
  { id: "aligning", title: "Aligning", note: "Light circles the ring while the keystone is minted (at least 2 s)", state: { status: "not-holder", access: "chip", phase: "minting" } },
  { id: "enter", title: "Hold to Enter", note: "The ring lit; hold the artwork, the ring fills clockwise", state: { status: "holder", access: null, phase: "idle" } },
  { id: "failed", title: "Not verified", note: "The ring red; the line says what to do", state: { status: "signed-out", access: "failed", phase: "idle", error: "This keystone couldn't be aligned." } },
  { id: "forge-error", title: "Forge failed", note: "The ring red; tap the artwork to retry", state: { status: "not-holder", access: "chip", phase: "error", error: "The network is busy. Try again." } },
];

/** The Dial on the live claim screen, every state side by side, plus one phone that plays the whole flow. */
export default function DialLab({ keystone, options, items }: { keystone: PublicKeystone; options: { slug: string; name: string }[]; items: GalleryItem[] }) {
  const router = useRouter();
  const [run, setRun] = useState(0);
  // The ring look used by the flow and every state; Ring versions shows them all.
  const [look, setLook] = useState<RingLook>("hugHalo");
  const looks = Object.keys(RING_LOOKS) as RingLook[];
  return (
    <main className="min-h-screen bg-surface px-6 py-8 sm:px-10">
      <header className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] text-text-secondary">Design lab, development only</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-tight">Dial claim</h1>
          <p className="mt-1 max-w-xl text-[13px] text-text-secondary">
            <code className="font-mono text-text-primary">components/nfc/Dial.tsx</code> on the live claim screen (<code className="font-mono">PlateClaim control=&quot;dial&quot;</code>).
            The artwork is the button: tap to sign in, hold to enter. <a href="/lab" className="text-accent">Back to the lab</a>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setRun((r) => r + 1)} className="rounded-xl border border-border-default bg-surface-raised px-3 py-2 text-[13px]">Replay all</button>
          <label className="flex items-center gap-2 text-[12px] text-text-secondary">
            Keystone
            <select value={keystone.slug} onChange={(e) => router.push(`/lab/dial?k=${encodeURIComponent(e.target.value)}`)}
              className="rounded-xl border border-border-default bg-surface-raised px-3 py-2 text-[13px] text-text-primary">
              {options.map((o) => <option key={o.slug} value={o.slug}>{o.name}</option>)}
            </select>
          </label>
        </div>
      </header>

      <section className="mb-14">
        <h2 className="mb-1 border-b border-border-subtle pb-3 text-[15px] font-semibold">My Keystones dial</h2>
        <p className="mb-5 mt-3 max-w-2xl text-[12px] text-text-secondary">
          Suggestions for the line around each keystone on My Keystones, on the standard light page and on a dark background.
          Operators set it in Customize → My Keystones Appearance → Dial (look, color, opacity, thickness, distance from edge).
        </p>
        <div className="flex flex-wrap gap-6">
          {HOME_RINGS.map((r) => (
            <figure key={r.name} className="w-[236px]">
              <div className="flex overflow-hidden rounded-2xl ring-1 ring-border-subtle">
                {["#E5E5E2", "#121212"].map((bg) => (
                  <div key={bg} className="flex flex-1 items-center justify-center py-6" style={{ background: bg }}>
                    <HomeRingTile keystone={keystone} look={r.look} />
                  </div>
                ))}
              </div>
              <figcaption className="mt-2">
                <span className="block text-[13px] font-medium">{r.name}</span>
                <span className="block text-[12px] text-text-muted">{r.note}</span>
                <span className="mt-0.5 block font-mono text-[11px] text-text-muted">{ringValues(r.look)}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="mb-14">
        <h2 className="mb-1 border-b border-border-subtle pb-3 text-[15px] font-semibold">Ring versions</h2>
        <p className="mb-5 mt-3 text-[12px] text-text-secondary">Each look at Tap to sign in (top) and while waiting (bottom). Pick one to use it in the flow and every state below.</p>
        <div className="flex flex-wrap gap-8">
          {looks.map((l) => (
            <figure key={`${keystone.slug}-${l}-${run}`} className="w-[230px]">
              {/* The previews hold their own buttons, so the picker is a div acting as a button and the previews are inert. */}
              <div role="button" tabIndex={0} onClick={() => setLook(l)} aria-pressed={look === l} aria-label={`Use ${RING_LOOKS[l].name}`}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLook(l); } }}
                className={`block w-full cursor-pointer rounded-2xl p-1 text-left focus-visible:outline-2 focus-visible:outline-accent ${look === l ? "ring-2 ring-accent" : "ring-1 ring-border-subtle hover:ring-border-default"}`}>
                <div inert className="pointer-events-none flex flex-col gap-1">
                  <Mini keystone={keystone} look={l} state={{ status: "signed-out", access: "chip", phase: "idle" }} />
                  <Mini keystone={keystone} look={l} state={{ status: "not-holder", access: "chip", phase: "minting" }} />
                </div>
              </div>
              <figcaption className="mt-2">
                <span className="block text-[13px] font-medium">{RING_LOOKS[l].name}{look === l ? " · selected" : ""}</span>
                <span className="block text-[12px] text-text-muted">{RING_LOOKS[l].note}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="mb-14">
        <h2 className="mb-5 border-b border-border-subtle pb-3 text-[15px] font-semibold">Play the flow · {RING_LOOKS[look].name}</h2>
        <FlowPhone key={`${keystone.slug}-${run}-${look}`} keystone={keystone} items={items} look={look} />
      </section>

      <section className="mb-14">
        <h2 className="mb-5 border-b border-border-subtle pb-3 text-[15px] font-semibold">Every state · {RING_LOOKS[look].name}</h2>
        <div className="flex flex-wrap gap-8">
          {CASES.map((c) => (
            <figure key={`${keystone.slug}-${c.id}-${run}`}>
              <PhonePreview>
                <div className="h-full overflow-y-auto">
                  <PlateClaim keystone={keystone} {...c.state} securing={c.state.securing} error={c.state.error} onClaim={() => {}} onEnter={() => {}} contained control="dial" dialLook={look} />
                </div>
              </PhonePreview>
              <figcaption className="mt-3 max-w-[312px]">
                <span className="block text-[13px] font-medium">{c.title}</span>
                <span className="block text-[12px] text-text-muted">{c.note}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>
    </main>
  );
}

/** Tap the item → checking → tap the artwork → sign-in stand-in → aligning → hold the artwork → the vault. */
function FlowPhone({ keystone, items, look }: { keystone: PublicKeystone; items: GalleryItem[]; look: RingLook }) {
  const [s, setS] = useState<State>({ status: "signed-out", access: null, phase: "idle" });
  const [signIn, setSignIn] = useState(false);
  const [inVault, setInVault] = useState(false);
  const timers = useRef<number[]>([]);
  const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
  useEffect(() => {
    at(900, () => setS((x) => ({ ...x, access: "verifying" })));
    at(2000, () => setS((x) => ({ ...x, access: "chip" }))); // the dial keeps "checking" up to 5 s
    return () => timers.current.forEach(clearTimeout);
  }, []);
  return (
    <figure>
      <PhonePreview>
        <div className="h-full overflow-y-auto">
          {inVault ? (
            <PlateVault keystone={keystone} items={items} onOpen={() => {}} contained animateGalleryEntrance />
          ) : (
            <PlateClaim keystone={keystone} {...s} securing={signIn} onClaim={() => setSignIn(true)} onEnter={() => setInVault(true)} contained control="dial" dialLook={look} />
          )}
        </div>
        {signIn && (
          <div className="absolute inset-0 z-30 flex items-end bg-black/40">
            <div className="w-full rounded-t-2xl bg-white p-6 text-[#161616]">
              <p className="text-[17px] font-semibold">Sign in to secure your keystone</p>
              <p className="mt-1 text-[13px] text-[#66665F]">Sample sign-in. The live app shows Privy here.</p>
              <button
                onClick={() => {
                  setSignIn(false);
                  setS((x) => ({ ...x, status: "not-holder", phase: "minting" }));
                  at(1800, () => setS((x) => ({ ...x, status: "holder", phase: "minted" })));
                }}
                className="mt-5 h-12 w-full rounded-md bg-[#161616] text-[15px] font-medium text-white"
              >
                Continue
              </button>
            </div>
          </div>
        )}
      </PhonePreview>
      <figcaption className="mt-3 max-w-[312px] text-[12px] text-text-muted">Tap the artwork when it says Tap to sign in, Continue on the sheet, then hold the artwork to enter.</figcaption>
    </figure>
  );
}

/** A cropped claim screen around the artwork, for comparing ring looks side by side. */
function Mini({ keystone, look, state }: { keystone: PublicKeystone; look: RingLook; state: State }) {
  return (
    <div className="relative h-[200px] overflow-hidden rounded-xl">
      <div className="absolute inset-x-0 top-1/2 h-[560px] -translate-y-1/2">
        <PlateClaim keystone={keystone} {...state} onClaim={() => {}} onEnter={() => {}} contained control="dial" dialLook={look} />
      </div>
    </div>
  );
}

/** A smaller My Keystones tile with its dial drawn at real thickness and distance, as on a phone. */
function HomeRingTile({ keystone, look }: { keystone: PublicKeystone; look: KeystonesStyle }) {
  const st = keystonesStyle(look);
  const ring = ringCss(st);
  return (
    <div className="relative" style={{ width: 92 }}>
      <div className="overflow-hidden" style={{ borderRadius: st.keystoneRadius, boxShadow: "0 1px 3px rgba(0,0,0,0.2), 0 10px 22px -6px rgba(0,0,0,0.45)" }}>
        <TokenCard keystone={keystone} />
      </div>
      {ring && <span className="pointer-events-none absolute" style={ring} />}
    </div>
  );
}

/** The console values for a suggestion. */
function ringValues(look: KeystonesStyle) {
  const st = keystonesStyle(look);
  if (st.ringStyle === "none") return "Look: None";
  const name = RING_STYLES.find((r) => r.value === st.ringStyle)?.label;
  return `${name} · ${st.ringColor} · ${st.ringOpacity}% · ${st.ringWidth}px · ${st.ringGap}px off`;
}
