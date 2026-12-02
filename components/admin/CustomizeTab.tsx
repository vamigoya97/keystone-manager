"use client";

import { useMemo, useState } from "react";
import type { ClaimStyle, Keystone, KeystoneTheme, ThemeMedia } from "@/lib/keystones";
import { CLAIM_LIMITS, MEDIA_MAX_BYTES, VIDEO_MAX_SECONDS, claimStyle, resolveTheme, sanitizeTheme } from "@/lib/theme";
import { PlateClaim, PlateDrops, type ClaimAccess, type MintPhase, type PlateKeystone } from "@/components/nfc/plate";
import { STYLE_LIMITS, dropsStyle, type DropsStyle } from "@/lib/appearance";
import { consoleDrops } from "@/lib/drops";
import type { MemberDrop } from "@/lib/keystones";
import type { AccessStatus } from "@/lib/useAccess";
import type { Detail } from "./AdminApp";
import { acceptFor, useMediaUpload } from "./MediaPicker";
import { DropTarget, PHONE_H, PHONE_W, PhoneCard } from "./PhoneCard";
import { RotateCcwIcon } from "lucide-react";
import { Button as UiButton } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import StyleControls from "./StyleControls";
import { Button, Field, useAdminApi } from "./ui";
import { Input } from "@/components/ui/input";

/**
 * The claim screen's states, numbered in the order a member meets them. The
 * Minting States card shows one at a time (pick it by number) and lists each
 * state's wording; editing a wording field shows that state. Not aligned
 * appears when a tap can't be verified.
 */
type PreviewState = {
  id: string;
  title: string;
  note?: string;
  status: AccessStatus;
  access: ClaimAccess;
  phase: MintPhase;
  securing?: boolean;
  copy?: { key: "aligning" | "secure" | "login" | "vault" | "failed"; standard: "verifying" | "claimButton" | "login" | "vault" | "failed"; max: number };
};
const PREVIEW_STATES: PreviewState[] = [
  { id: "tap", title: "Tapped: aligning", note: "The keystone is being checked.", status: "signed-out", access: "verifying", phase: "idle", copy: { key: "aligning", standard: "verifying", max: CLAIM_LIMITS.alertChars } },
  { id: "failed", title: "Not aligned", note: "The tap couldn't be verified.", status: "signed-out", access: "failed", phase: "idle", copy: { key: "failed", standard: "failed", max: CLAIM_LIMITS.alertChars } },
  { id: "slide", title: "Ready to secure", note: "Tap the orb here to play the claim.", status: "signed-out", access: "chip", phase: "idle", copy: { key: "secure", standard: "claimButton", max: CLAIM_LIMITS.labelChars } },
  { id: "login", title: "Log in", note: "Skipped when already signed in.", status: "signed-out", access: "chip", phase: "idle", securing: true, copy: { key: "login", standard: "login", max: CLAIM_LIMITS.labelChars } },
  { id: "vault", title: "Forging, then the vault", note: "Then the member slides the orb to open the vault.", status: "not-holder", access: "chip", phase: "minting", copy: { key: "vault", standard: "vault", max: CLAIM_LIMITS.labelChars } },
  { id: "holder", title: "Holder returns", note: "Slide the orb to enter.", status: "holder", access: null, phase: "idle" },
];

/** What this tab owns; the vault banner is set in the Drops tab. */
const own = (t: KeystoneTheme) => JSON.stringify(sanitizeTheme({ background: t.background, claim: t.claim, drops: t.drops }));

/**
 * The keystone's member screens, as phone cards side by side: Look and Feel
 * (the claim screen's background media, color and how it shows, text color,
 * and the keystone artwork's size and frame), Minting States (one preview,
 * each state picked by its number, with every state's wording) and Drops
 * Window (its own background, and the drop cards' size, shape, frame and
 * layout). One Save covers them all.
 */
export default function CustomizeTab({
  detail,
  onChange,
}: {
  detail: Detail;
  onChange: (next?: Partial<Detail>) => void;
}) {
  const { keystone } = detail;
  const api = useAdminApi();
  const [theme, setTheme] = useState<KeystoneTheme>(keystone.theme ?? {});
  const [previewId, setPreviewId] = useState("slide");
  /** The claim demo: log in, then forging into the vault, then back to the chosen state. */
  const [playing, setPlaying] = useState<"login" | "minting" | "minted" | null>(null);
  const [replay, setReplay] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = own(theme) !== own(keystone.theme ?? {});
  const style = claimStyle(theme.claim);
  const copy = resolveTheme({ ...keystone, theme: {} }).claim;

  /** Drops window: its background media, or one style field (`undefined` = standard). */
  function setDrops(change: { background?: ThemeMedia | null; style?: DropsStyle | null }) {
    setSaved(false);
    setTheme((t) => {
      const d = { ...t.drops };
      if (change.background !== undefined) d.background = change.background ?? undefined;
      if (change.style !== undefined) d.style = change.style ?? undefined;
      return { ...t, drops: d.background || d.style ? d : undefined };
    });
  }
  const dropsLook = theme.drops?.style;
  const cards = dropsStyle(dropsLook);
  const setCards = (patch: Partial<DropsStyle>) => setDrops({ style: { ...dropsLook, ...patch } });

  function setBackground(m: ThemeMedia | undefined) {
    setSaved(false);
    setTheme((t) => ({ ...t, background: m ? { media: m } : undefined }));
  }

  /** Change one part of the claim styling; `undefined` resets a field to the standard look. */
  function setClaim<K extends keyof ClaimStyle>(key: K, value: ClaimStyle[K] extends object | undefined ? Partial<NonNullable<ClaimStyle[K]>> | ClaimStyle[K] : ClaimStyle[K]) {
    setSaved(false);
    setTheme((t) => {
      const c: ClaimStyle = { ...t.claim };
      const prev = c[key];
      c[key] = (value && typeof value === "object" ? { ...(prev as object), ...value } : value) as ClaimStyle[K];
      return { ...t, claim: c };
    });
  }

  /** Rewrite the claim styling at once (used by Back to standard). */
  function patchClaim(fn: (c: ClaimStyle) => ClaimStyle) {
    setSaved(false);
    setTheme((t) => ({ ...t, claim: fn({ ...t.claim }) }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      // The banner comes from the saved keystone, so changes made in the Gallery tab are kept.
      const json = { theme: { ...theme, gallery: keystone.theme?.gallery } };
      const exp = await api<Keystone>(`/api/admin/keystones/${keystone.slug}`, { method: "PATCH", json });
      setTheme(exp.theme ?? {});
      onChange({ keystone: exp });
      setSaved(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  function showState(id: string) {
    setPreviewId(id);
    setPlaying(null);
    setReplay((r) => r + 1);
  }
  const stateIndex = Math.max(0, PREVIEW_STATES.findIndex((p) => p.id === previewId));
  const state = PREVIEW_STATES[stateIndex];

  const preview = useMemo(() => ({ ...keystone, theme }), [keystone, theme]);
  const L = CLAIM_LIMITS;
  const bgUpload = useMediaUpload({ slug: keystone.slug }, (m) => { setBackground(m); setError(null); });
  const dropsUpload = useMediaUpload({ slug: keystone.slug }, (m) => { setDrops({ background: m }); setError(null); });

  // The Drops window as members see it: every committed vault (the original set last).
  const memberDrops: MemberDrop[] = useMemo(
    () =>
      consoleDrops(keystone)
        .filter((d) => d.status !== "draft")
        .sort((a, b) => Number(!!a.original) - Number(!!b.original) || b.sendAt.localeCompare(a.sendAt)),
    [keystone]
  );

  const problem = error || bgUpload.error || dropsUpload.error;
  const status = problem || (dirty ? "Unsaved changes" : saved ? "Saved, live for members" : "Saved");
  const statusTone = problem ? "text-rose" : dirty ? "text-amber" : saved ? "text-emerald" : "text-muted-foreground";
  const actions = (
    <>
      <Button variant="primary" busy={saving} disabled={!dirty || bgUpload.busy || dropsUpload.busy} onClick={save} className="flex-1">Save customization</Button>
      <Button disabled={!dirty || saving} onClick={() => { setTheme(keystone.theme ?? {}); setError(null); bgUpload.setError(null); dropsUpload.setError(null); }}>Reset</Button>
    </>
  );
  const card = { status, statusTone, actions };
  const aligned = PREVIEW_STATES.find((p) => p.id === "slide")!;
  const lookChanged =
    !!theme.claim?.backgroundColor || theme.claim?.dim !== undefined || theme.claim?.opacity !== undefined || theme.claim?.saturation !== undefined || !!theme.claim?.text?.color || !!theme.claim?.artwork;

  return (
    // Side by side at one shared height; scrolls sideways when the window is narrower than both.
    <div className="flex flex-nowrap items-stretch gap-4 overflow-x-auto pb-3">
      <PhoneCard
        id="customize-look"
        title="Look and Feel"
        caption="Member preview · Claim screen"
        note={
          <>
            Background: PNG, JPG, WebP, GIF, AVIF, or MP4/WebM up to {VIDEO_MAX_SECONDS}s
            <br />
            Up to {MEDIA_MAX_BYTES / (1024 * 1024)} MB · 9:16 works best. Keystone size is a share of the screen&apos;s width.
          </>
        }
        {...card}
        controls={
          <StyleControls
            onReset={
              lookChanged
                ? () => patchClaim((c) => ({ ...c, backgroundColor: undefined, dim: undefined, opacity: undefined, saturation: undefined, artwork: undefined, text: c.text && { ...c.text, color: undefined } }))
                : undefined
            }
            groups={[
              {
                title: "Background",
                fields: [
                  { label: "Color", color: theme.claim?.backgroundColor, standard: "#E5E5E2", onColor: (v) => setClaim("backgroundColor", v) },
                  { label: "Opacity", value: style.opacity, unit: "%", ...L.opacity, standard: 100, onChange: (v) => setClaim("opacity", v) },
                  { label: "Saturation", value: style.saturation, unit: "%", ...L.saturation, standard: 100, onChange: (v) => setClaim("saturation", v) },
                  { label: "Darken", value: style.dim, unit: "%", ...L.dim, standard: 0, onChange: (v) => setClaim("dim", v) },
                ],
              },
              { title: "Text", fields: [{ label: "Color", color: theme.claim?.text?.color, standard: "#161616", onColor: (v) => setClaim("text", { color: v }) }] },
              {
                title: "Keystone",
                fields: [
                  { label: "Size", value: style.artwork.size, unit: "%", ...L.size, standard: 50, onChange: (v) => setClaim("artwork", { size: v }) },
                  { label: "Shadow", value: style.artwork.shadow, unit: "%", ...L.shadow, standard: 0, onChange: (v) => setClaim("artwork", { shadow: v }) },
                  { label: "Corner radius", value: style.artwork.radius, unit: "px", ...L.radius, standard: 0, onChange: (v) => setClaim("artwork", { radius: v }) },
                  { label: "Border width", value: style.artwork.borderWidth, unit: "px", ...L.borderWidth, standard: 0, onChange: (v) => setClaim("artwork", { borderWidth: v }) },
                  { label: "Border color", color: theme.claim?.artwork?.borderColor, standard: "#FFFFFF", onColor: (v) => setClaim("artwork", { borderColor: v }) },
                ],
              },
            ]}
          />
        }
      >
        <ClaimScreen keystone={preview} state={aligned} />
        {/* Click or drop anywhere on the phone for the background media, like the Appearance editors. */}
        <DropTarget
          label="background"
          hasMedia={!!theme.background?.media}
          accept={acceptFor(false)}
          upload={bgUpload}
          onRemove={() => setBackground(undefined)}
          className="absolute inset-0"
          hintClassName="left-1/2 top-4 -translate-x-1/2"
          removeClassName="right-3 top-3"
        />
      </PhoneCard>

      <PhoneCard
        id="customize-states"
        title="Minting States"
        caption={`${stateIndex + 1} · ${state.title}`}
        note={state.note}
        {...card}
        controls={
          <div className="grid w-[232px] gap-3">
            <div className="flex items-center justify-between gap-2">
              <ToggleGroup type="single" variant="outline" size="sm" value={previewId} onValueChange={(v) => v && showState(v)} aria-label="Claim screen state">
                {PREVIEW_STATES.map((p, i) => (
                  <ToggleGroupItem key={p.id} value={p.id} title={p.title} aria-label={`State ${i + 1}: ${p.title}`} className="min-w-0 shrink-0 px-0 tabular-nums" style={{ width: 30 }}>
                    {i + 1}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <UiButton variant="ghost" size="icon" onClick={() => showState(previewId)} aria-label="Replay" title="Replay">
                <RotateCcwIcon />
              </UiButton>
            </div>
            <p className="text-xs text-muted-foreground">{state.title}</p>
            <fieldset className="grid gap-3">
              <legend className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Wording</legend>
              {PREVIEW_STATES.map((p, i) =>
                p.copy ? (
                  <CopyInput
                    key={p.id}
                    label={`${i + 1} · ${p.title}`}
                    placeholder={copy[p.copy.standard]}
                    max={p.copy.max}
                    value={theme.claim?.alerts?.[p.copy.key]}
                    onChange={(v) => setClaim("alerts", { [p.copy!.key]: v })}
                    onFocus={() => previewId !== p.id && showState(p.id)}
                  />
                ) : null,
              )}
            </fieldset>
            <p className="text-[11px] leading-snug text-muted-foreground/80">
              Empty fields use the standard wording in grey. Tap the orb on the preview to play the claim from this state.
            </p>
          </div>
        }
      >
        <ClaimScreen
          key={`${previewId}-${replay}`}
          keystone={preview}
          state={state}
          playing={playing}
          onClaim={() => {
            // Demo the claim: log in, forging, the vault opening, then back to the chosen state.
            const next = (q: typeof playing) => (cur: typeof playing) => (cur ? q : cur);
            setPlaying("login");
            setTimeout(() => setPlaying(next("minting")), 1400);
            setTimeout(() => setPlaying(next("minted")), 3000);
            setTimeout(() => setPlaying(null), 3800);
          }}
        />
      </PhoneCard>

      <PhoneCard
        id="customize-drops"
        title="Drops Window"
        caption="Member preview · Drops"
        note={
          <>
            Shown when a member can open two or more drops. Background: PNG, JPG, WebP, GIF, AVIF, or MP4/WebM up to {VIDEO_MAX_SECONDS}s; without one it uses the
            claim screen&apos;s. Card media is each drop&apos;s banner (Drops tab).
          </>
        }
        {...card}
        controls={
          <StyleControls
            onReset={dropsLook ? () => setDrops({ style: null }) : undefined}
            groups={[
              {
                title: "Drop cards",
                fields: [
                  { label: "Width", value: cards.cardSize, unit: "%", ...STYLE_LIMITS.cardSize, onChange: (v) => setCards({ cardSize: v }) },
                  {
                    label: "Shape",
                    choice: cards.cardShape,
                    standard: STYLE_LIMITS.cardShape.standard,
                    options: [{ value: "3:1", label: "3:1" }, { value: "2:1", label: "2:1" }, { value: "1:1", label: "1:1" }],
                    onChoice: (v) => setCards({ cardShape: v === "2:1" || v === "1:1" ? v : "3:1" }),
                  },
                  { label: "Padding", value: cards.cardPadding, unit: "px", ...STYLE_LIMITS.cardPadding, onChange: (v) => setCards({ cardPadding: v }) },
                  { label: "Spacing", value: cards.cardGap, unit: "px", ...STYLE_LIMITS.cardGap, onChange: (v) => setCards({ cardGap: v }) },
                  { label: "Shadow", value: cards.cardShadow, unit: "%", ...STYLE_LIMITS.cardShadow, onChange: (v) => setCards({ cardShadow: v }) },
                  { label: "Corner radius", value: cards.cardRadius, unit: "px", ...STYLE_LIMITS.cardRadius, onChange: (v) => setCards({ cardRadius: v }) },
                  { label: "Border width", value: cards.cardBorderWidth, unit: "px", ...STYLE_LIMITS.borderWidth, onChange: (v) => setCards({ cardBorderWidth: v }) },
                  { label: "Border color", color: dropsLook?.cardBorderColor, standard: STYLE_LIMITS.borderColor.standard, onColor: (c) => setCards({ cardBorderColor: c }) },
                ],
              },
              {
                title: "Cards layout",
                fields: [
                  {
                    label: "Direction",
                    choice: cards.cardsDirection,
                    standard: STYLE_LIMITS.keystonesDirection.standard,
                    options: [{ value: "column", label: "Column" }, { value: "row", label: "Row" }],
                    onChoice: (v) => setCards({ cardsDirection: v === "row" ? "row" : "column" }),
                  },
                  { label: "X (left ↔ right)", value: cards.cardsX, unit: "%", ...STYLE_LIMITS.cardsX, onChange: (v) => setCards({ cardsX: v }) },
                  { label: "Y (up ↕ down)", value: cards.cardsY, unit: "%", ...STYLE_LIMITS.cardsY, onChange: (v) => setCards({ cardsY: v }) },
                ],
              },
              {
                title: "Background",
                fields: [
                  { label: "Opacity", value: cards.opacity, unit: "%", ...STYLE_LIMITS.opacity, onChange: (v) => setCards({ opacity: v }) },
                  { label: "Saturation", value: cards.saturation, unit: "%", ...STYLE_LIMITS.saturation, onChange: (v) => setCards({ saturation: v }) },
                  { label: "Darken", value: cards.dim, unit: "%", ...STYLE_LIMITS.dim, onChange: (v) => setCards({ dim: v }) },
                ],
              },
            ]}
          />
        }
      >
        {/* The window at phone size, scaled into the card; a still picture under the drop target. */}
        <div
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 origin-top-left overflow-hidden"
          style={{ width: SCREEN_W, height: PHONE_H / SCREEN_SCALE, transform: `scale(${SCREEN_SCALE})` }}
        >
          {memberDrops.length ? (
            <PlateDrops
              keystone={preview}
              drops={memberDrops}
              items={keystone.gallery}
              newDrops={memberDrops.filter((d) => !d.original).slice(0, 1).map((d) => d.id)}
              onOpen={() => {}}
              myKeystones
              contained
              screen={{ w: SCREEN_W, h: PHONE_H / SCREEN_SCALE }}
            />
          ) : (
            <p className="p-8 text-center text-sm text-white/70">No drops yet</p>
          )}
        </div>
        <DropTarget
          label="Drops background"
          hasMedia={!!theme.drops?.background}
          emptyHint={theme.background?.media ? "Same as the claim screen · Upload own" : undefined}
          accept={acceptFor(false)}
          upload={dropsUpload}
          onRemove={() => setDrops({ background: null })}
          className="absolute inset-0"
          hintClassName="left-1/2 bottom-4 -translate-x-1/2"
          removeClassName="right-3 top-3"
        />
      </PhoneCard>
    </div>
  );
}

/** Rendered at a real phone width, then scaled into the card's phone. */
const SCREEN_W = 375;
const SCREEN_SCALE = PHONE_W / SCREEN_W;

/** The member claim screen in one state, at phone size. Without onClaim it's a still picture. */
function ClaimScreen({
  keystone,
  state,
  playing = null,
  onClaim,
}: {
  keystone: PlateKeystone;
  state: PreviewState;
  playing?: "login" | "minting" | "minted" | null;
  onClaim?: () => void;
}) {
  return (
    <div
      className={`absolute left-0 top-0 origin-top-left overflow-y-auto ${onClaim ? "" : "pointer-events-none"}`}
      style={{ width: SCREEN_W, height: PHONE_H / SCREEN_SCALE, transform: `scale(${SCREEN_SCALE})` }}
      aria-hidden={!onClaim}
    >
      <PlateClaim
        keystone={keystone}
        status={state.status}
        access={state.access}
        phase={playing && playing !== "login" ? playing : state.phase}
        securing={playing ? playing === "login" : state.securing}
        onClaim={onClaim ?? (() => {})}
        onEnter={() => {}}
        contained
      />
    </div>
  );
}

// ── Form pieces ─────────────────────────────────────────────────

function CopyInput({
  label,
  placeholder,
  value,
  max = CLAIM_LIMITS.alertChars,
  onChange,
  onFocus,
}: {
  label: string;
  placeholder: string;
  value?: string;
  max?: number;
  onChange: (v: string | undefined) => void;
  onFocus?: () => void;
}) {
  return (
    <Field label={label}>
      <Input
        placeholder={placeholder}
        value={value ?? ""}
        maxLength={max}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value || undefined)}
      />
    </Field>
  );
}
