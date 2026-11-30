"use client";

import { useMemo, useState } from "react";
import type { ClaimStyle, Keystone, KeystoneTheme, ThemeMedia } from "@/lib/keystones";
import { CLAIM_LIMITS, MEDIA_MAX_BYTES, VIDEO_MAX_SECONDS, claimStyle, resolveTheme, sanitizeTheme } from "@/lib/theme";
import { PlateClaim, type ClaimAccess, type MintPhase, type PlateKeystone } from "@/components/nfc/plate";
import type { AccessStatus } from "@/lib/useAccess";
import type { Detail } from "./AdminApp";
import { acceptFor, useMediaUpload } from "./MediaPicker";
import { DropTarget, PHONE_H, PHONE_W, PhoneCard } from "./PhoneCard";
import { RotateCcwIcon } from "lucide-react";
import { Button as UiButton } from "@/components/ui/button";
import StyleControls from "./StyleControls";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button, Field, useAdminApi } from "./ui";
import { Input } from "@/components/ui/input";

/**
 * The claim screen's states as the preview shows them (the name is the
 * tooltip). i–iv are the four steps of a claim, numbered like their wording
 * fields: tap the keystone, tap the diamond to secure, log in, and the vault opens with
 * no second tap. v is a holder coming back.
 */
type PreviewState = { id: string; numeral: string; name: string; status: AccessStatus; access: ClaimAccess; phase: MintPhase; securing?: boolean };
const PREVIEW_STATES: PreviewState[] = [
  { id: "tap", numeral: "i", name: "Keystone tapped: aligning", status: "signed-out", access: "verifying", phase: "idle" },
  { id: "slide", numeral: "ii", name: "Aligned: tap the diamond to secure", status: "signed-out", access: "chip", phase: "idle" },
  { id: "login", numeral: "iii", name: "Log in (only when signed out)", status: "signed-out", access: "chip", phase: "idle", securing: true },
  { id: "vault", numeral: "iv", name: "Forging, then the vault opens on its own", status: "not-holder", access: "chip", phase: "minting" },
  { id: "holder", numeral: "v", name: "Holder returns: tap the diamond to enter", status: "holder", access: null, phase: "idle" },
];

/** The four claim steps' claim control wording, in order; each previews its step. */
const STEP_COPY = [
  { key: "aligning", label: "i · Tap keystone", preview: "tap", standard: "verifying", max: CLAIM_LIMITS.alertChars },
  { key: "secure", label: "ii · Tap to secure", preview: "slide", standard: "claimButton", max: CLAIM_LIMITS.labelChars },
  { key: "login", label: "iii · Log in", preview: "login", standard: "login", max: CLAIM_LIMITS.labelChars },
  { key: "vault", label: "iv · Open the vault", preview: "vault", standard: "vault", max: CLAIM_LIMITS.labelChars },
] as const;

/** What this tab owns; the gallery banner is set in the Gallery tab. */
const own = (t: KeystoneTheme) => JSON.stringify(sanitizeTheme({ background: t.background, claim: t.claim }));

/**
 * The claim screen, as three phone cards like the operator Appearance editors:
 * Background Set Up (media, color and how the media shows), Keystone (the
 * artwork's size and frame) and Minting States (the four claim steps and a
 * returning holder, with their wording). Each card previews the real claim
 * screen at phone size; one Save covers all three.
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
  /** The claim demo: log in, then forging into the vault, then back to the chosen step. */
  const [playing, setPlaying] = useState<"login" | "minting" | "minted" | null>(null);
  const [replay, setReplay] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = own(theme) !== own(keystone.theme ?? {});
  const style = claimStyle(theme.claim);
  const copy = resolveTheme({ ...keystone, theme: {} }).claim;
  const state = PREVIEW_STATES.find((s) => s.id === previewId) ?? PREVIEW_STATES[1];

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

  const preview = useMemo(() => ({ ...keystone, theme }), [keystone, theme]);
  const L = CLAIM_LIMITS;
  const bgUpload = useMediaUpload({ slug: keystone.slug }, (m) => { setBackground(m); setError(null); });

  const problem = error || bgUpload.error;
  const status = problem || (dirty ? "Unsaved changes" : saved ? "Saved, live for members" : "Saved");
  const statusTone = problem ? "text-rose" : dirty ? "text-amber" : saved ? "text-emerald" : "text-muted-foreground";
  const actions = (
    <>
      <Button variant="primary" busy={saving} disabled={!dirty || bgUpload.busy} onClick={save} className="flex-1">Save customization</Button>
      <Button disabled={!dirty || saving} onClick={() => { setTheme(keystone.theme ?? {}); setError(null); bgUpload.setError(null); }}>Reset</Button>
    </>
  );
  const card = { status, statusTone, actions };
  const aligned = PREVIEW_STATES[1];

  return (
    <div className="flex flex-wrap items-start gap-6">
      <PhoneCard
        id="customize-background"
        title="Background Set Up"
        caption="Member preview · Claim screen"
        note={
          <>
            PNG, JPG, WebP, GIF, AVIF, or MP4/WebM up to {VIDEO_MAX_SECONDS}s
            <br />
            Up to {MEDIA_MAX_BYTES / (1024 * 1024)} MB · 9:16 works best
          </>
        }
        {...card}
        controls={
          <StyleControls
            onReset={
              theme.claim?.backgroundColor || theme.claim?.dim !== undefined || theme.claim?.opacity !== undefined || theme.claim?.saturation !== undefined || theme.claim?.text?.color
                ? () => patchClaim((c) => ({ ...c, backgroundColor: undefined, dim: undefined, opacity: undefined, saturation: undefined, text: c.text && { ...c.text, color: undefined } }))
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
        id="customize-keystone"
        title="Keystone"
        caption="Member preview · Claim screen"
        note="Size is a share of the screen's width; the artwork keeps its own proportions."
        {...card}
        controls={
          <StyleControls
            onReset={theme.claim?.artwork ? () => patchClaim((c) => ({ ...c, artwork: undefined })) : undefined}
            groups={[
              {
                title: "Keystone",
                fields: [
                  { label: "Size", value: style.artwork.size, unit: "%", ...L.size, standard: 100, onChange: (v) => setClaim("artwork", { size: v }) },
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
      </PhoneCard>

      <PhoneCard
        id="customize-states"
        title="Minting States"
        caption="Tap the diamond to play the claim"
        {...card}
        controls={
          <div className="grid w-[252px] gap-3">
            <div className="flex items-center justify-between gap-2">
              <ToggleGroup type="single" variant="outline" size="sm" value={previewId} onValueChange={(v) => v && showState(v)} aria-label="Claim screen state">
                {PREVIEW_STATES.map((p) => (
                  <ToggleGroupItem key={p.id} value={p.id} title={p.name} aria-label={`${p.numeral}: ${p.name}`} className="min-w-8 font-mono">
                    {p.numeral}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <UiButton variant="ghost" size="icon" onClick={() => setReplay((r) => r + 1)} aria-label="Replay" title="Replay">
                <RotateCcwIcon />
              </UiButton>
            </div>
            <p className="text-xs text-muted-foreground">{state.name}</p>
            <fieldset className="grid gap-3">
              <legend className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Wording</legend>
              {STEP_COPY.map((s) => (
                <CopyInput
                  key={s.key}
                  label={s.label}
                  placeholder={copy[s.standard]}
                  max={s.max}
                  value={theme.claim?.alerts?.[s.key]}
                  onChange={(v) => setClaim("alerts", { [s.key]: v })}
                  onFocus={() => showState(s.preview)}
                />
              ))}
              <CopyInput label="Not aligned" placeholder={copy.failed} value={theme.claim?.alerts?.failed} onChange={(v) => setClaim("alerts", { failed: v })} />
            </fieldset>
            <p className="text-[11px] leading-snug text-muted-foreground/80">
              Empty fields use the standard wording in grey. Step iii is skipped when the member is already signed in; at iv the vault opens on its own.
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
            // Demo the claim: log in, forging, the vault opening, then back to where it started.
            const next = (p: typeof playing) => (q: typeof playing) => (q ? p : q);
            setPlaying("login");
            setTimeout(() => setPlaying(next("minting")), 1400);
            setTimeout(() => setPlaying(next("minted")), 3000);
            setTimeout(() => setPlaying(null), 3800);
          }}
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
