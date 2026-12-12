"use client";

import { useMemo, useState } from "react";
import type { ClaimStyle, Keystone, KeystoneTheme, ThemeMedia } from "@/lib/keystones";
import { CLAIM_LIMITS, CLAIM_RING_STANDARD, MEDIA_MAX_BYTES, VIDEO_MAX_SECONDS, claimStyle, sanitizeTheme } from "@/lib/theme";
import { PlateClaim, PlateDrops, type ClaimAccess, type MintPhase, type PlateKeystone } from "@/components/nfc/plate";
import { RING_STANDARD, STYLE_LIMITS, dropsStyle, type DropsStyle } from "@/lib/appearance";
import { dialGroup } from "./dialGroup";
import { consoleDrops } from "@/lib/drops";
import type { MemberDrop } from "@/lib/keystones";
import type { AccessStatus } from "@/lib/useAccess";
import type { Detail } from "./AdminApp";
import { acceptFor, useMediaUpload } from "./MediaPicker";
import { DropTarget, PHONE_H, PHONE_W, PhoneCard } from "./PhoneCard";
import StyleControls from "./StyleControls";
import { Button, useAdminApi } from "./ui";

/** The claim screen as Look and Feel previews it: tapped and ready to secure. */
const READY_STATE = { status: "signed-out" as AccessStatus, access: "chip" as ClaimAccess, phase: "idle" as MintPhase };

/** What this tab owns; the vault banner is set in the Drops tab. */
const own = (t: KeystoneTheme) => JSON.stringify(sanitizeTheme({ background: t.background, claim: t.claim, drops: t.drops }));

/**
 * The keystone's member screens, as phone cards side by side: Look and Feel
 * (the claim screen) and Drops Window. Both offer the same controls as the
 * operator's screens: the element's size and frame, its layout, the
 * background's media, color and how it shows, and the text color. One Save
 * covers them all.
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
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = own(theme) !== own(keystone.theme ?? {});
  const style = claimStyle(theme.claim);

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
  const lookChanged =
    !!theme.claim?.backgroundColor || theme.claim?.dim !== undefined || theme.claim?.opacity !== undefined || theme.claim?.saturation !== undefined || !!theme.claim?.text?.color || !!theme.claim?.artwork || !!theme.claim?.dial;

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
                ? () => patchClaim((c) => ({ ...c, backgroundColor: undefined, dim: undefined, opacity: undefined, saturation: undefined, artwork: undefined, dial: undefined, text: c.text && { ...c.text, color: undefined } }))
                : undefined
            }
            groups={[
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
              // The ring around the artwork that lights up through the claim.
              dialGroup(style.dial, theme.claim?.dial, CLAIM_RING_STANDARD, (patch) => setClaim("dial", patch)),
              {
                title: "Layout",
                fields: [
                  { label: "X (left ↔ right)", value: style.artwork.x, unit: "%", ...L.x, standard: 0, onChange: (v) => setClaim("artwork", { x: v }) },
                  { label: "Y (up ↕ down)", value: style.artwork.y, unit: "%", ...L.y, standard: 0, onChange: (v) => setClaim("artwork", { y: v }) },
                ],
              },
              {
                title: "Background",
                fields: [
                  { label: "Color", color: theme.claim?.backgroundColor, standard: LIGHT_PAGE, onColor: (v) => setClaim("backgroundColor", v) },
                  { label: "Opacity", value: style.opacity, unit: "%", ...L.opacity, standard: 100, onChange: (v) => setClaim("opacity", v) },
                  { label: "Saturation", value: style.saturation, unit: "%", ...L.saturation, standard: 100, onChange: (v) => setClaim("saturation", v) },
                  { label: "Darken", value: style.dim, unit: "%", ...L.dim, standard: 0, onChange: (v) => setClaim("dim", v) },
                ],
              },
              { title: "Text", fields: [{ label: "Color", color: theme.claim?.text?.color, standard: DARK_INK, onColor: (v) => setClaim("text", { color: v }) }] },
            ]}
          />
        }
      >
        <ClaimScreen keystone={preview} />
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
                  { label: "Size", value: cards.cardSize, unit: "%", ...STYLE_LIMITS.cardSize, onChange: (v) => setCards({ cardSize: v }) },
                  { label: "Shadow", value: cards.cardShadow, unit: "%", ...STYLE_LIMITS.cardShadow, onChange: (v) => setCards({ cardShadow: v }) },
                  { label: "Corner radius", value: cards.cardRadius, unit: "px", ...STYLE_LIMITS.cardRadius, onChange: (v) => setCards({ cardRadius: v }) },
                  { label: "Border width", value: cards.cardBorderWidth, unit: "px", ...STYLE_LIMITS.borderWidth, onChange: (v) => setCards({ cardBorderWidth: v }) },
                  { label: "Border color", color: dropsLook?.cardBorderColor, standard: STYLE_LIMITS.borderColor.standard, onColor: (c) => setCards({ cardBorderColor: c }) },
                  {
                    label: "Shape",
                    choice: cards.cardShape,
                    standard: STYLE_LIMITS.cardShape.standard,
                    options: [{ value: "3:1", label: "3:1" }, { value: "2:1", label: "2:1" }, { value: "1:1", label: "1:1" }],
                    onChoice: (v) => setCards({ cardShape: v === "2:1" || v === "1:1" ? v : "3:1" }),
                  },
                ],
              },
              dialGroup(cards, dropsLook, RING_STANDARD, setCards),
              {
                title: "Layout",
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
                  { label: "Padding", value: cards.cardPadding, unit: "px", ...STYLE_LIMITS.cardPadding, onChange: (v) => setCards({ cardPadding: v }) },
                  { label: "Spacing", value: cards.cardGap, unit: "px", ...STYLE_LIMITS.cardGap, onChange: (v) => setCards({ cardGap: v }) },
                ],
              },
              {
                title: "Background",
                fields: [
                  // Without its own color the window uses the claim screen's.
                  { label: "Color", color: dropsLook?.backgroundColor, standard: theme.claim?.backgroundColor ?? LIGHT_PAGE, onColor: (c) => setCards({ backgroundColor: c }) },
                  { label: "Opacity", value: cards.opacity, unit: "%", ...STYLE_LIMITS.opacity, onChange: (v) => setCards({ opacity: v }) },
                  { label: "Saturation", value: cards.saturation, unit: "%", ...STYLE_LIMITS.saturation, onChange: (v) => setCards({ saturation: v }) },
                  { label: "Darken", value: cards.dim, unit: "%", ...STYLE_LIMITS.dim, onChange: (v) => setCards({ dim: v }) },
                ],
              },
              { title: "Text", fields: [{ label: "Color", color: dropsLook?.textColor, standard: DARK_INK, onColor: (c) => setCards({ textColor: c }) }] },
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

/** The member screens' standard page and text colors. */
const LIGHT_PAGE = "#E5E5E2";
const DARK_INK = "#161616";

/** Rendered at a real phone width, then scaled into the card's phone. */
const SCREEN_W = 375;
const SCREEN_SCALE = PHONE_W / SCREEN_W;

/** The member claim screen, ready to secure, at phone size: a still picture. */
function ClaimScreen({ keystone }: { keystone: PlateKeystone }) {
  return (
    <div
      className="pointer-events-none absolute left-0 top-0 origin-top-left overflow-y-auto"
      // A size container, so the artwork's X/Y shift is % of this phone screen.
      style={{ width: SCREEN_W, height: PHONE_H / SCREEN_SCALE, transform: `scale(${SCREEN_SCALE})`, containerType: "size" }}
      aria-hidden
    >
      <PlateClaim keystone={keystone} {...READY_STATE} onClaim={() => {}} onEnter={() => {}} contained />
    </div>
  );
}
