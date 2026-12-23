"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { ClaimStyle, Keystone, KeystoneTheme, ThemeMedia } from "@/lib/keystones";
import { CLAIM_LIMITS, MEDIA_MAX_BYTES, VIDEO_MAX_SECONDS, claimStyle, legacyLook, resolveLook, sanitizeTheme, withoutLegacyLook } from "@/lib/theme";
import { PlateClaim, PlateDrops, type ClaimAccess, type MintPhase, type PlateKeystone } from "@/components/nfc/plate";
import { RING_STANDARD, STYLE_LIMITS, dropAspect, dropsStyle, keystoneShadow, ringCss, ringOutline, type DropsStyle, type KeystoneLook, type KeystoneLookFields } from "@/lib/appearance";
import TokenCard from "@/components/nfc/TokenCard";
import { MediaView } from "@/components/nfc/themed";
import { dialGroup } from "./dialGroup";
import { consoleDrops } from "@/lib/drops";
import type { MemberDrop } from "@/lib/keystones";
import type { AccessStatus } from "@/lib/useAccess";
import type { Detail } from "./AdminApp";
import { acceptFor, useMediaUpload } from "./MediaPicker";
import { DropTarget, ItemCard, PHONE_H, PHONE_W, PhoneCard } from "./PhoneCard";
import StyleControls from "./StyleControls";
import { Button, useAdminApi } from "./ui";

/** The claim screen as Look and Feel previews it: tapped and ready to secure. */
const READY_STATE = { status: "signed-out" as AccessStatus, access: "chip" as ClaimAccess, phase: "idle" as MintPhase };

/** What this tab owns; the vault banner is set in the Drops tab. */
const own = (t: KeystoneTheme) => JSON.stringify(sanitizeTheme({ background: t.background, look: t.look, claim: t.claim, drops: t.drops }));

/**
 * The keystone's customization, split in two: items (the keystone artwork and
 * its drop cards: how each looks, the same on every page) and pages (the claim
 * screen and the Drops window: each one's layout, background and text). One
 * Save covers them all.
 */
export default function CustomizeTab({
  detail,
  onChange,
  children,
}: {
  detail: Detail;
  onChange: (next?: Partial<Detail>) => void;
  /** Lays out the item cards and the page cards (AdminApp puts them under Items and Pages). */
  children: (parts: { items: ReactNode; pages: ReactNode }) => ReactNode;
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

  // The keystone's look on every page. Corners, shadow and dial saved on the claim screen before are folded in on the first change.
  const look = resolveLook(theme);
  function setLook(patch: Partial<KeystoneLook> | null) {
    setSaved(false);
    setTheme((t) => ({ ...t, look: patch ? { ...legacyLook(t.claim), ...t.look, ...patch } : undefined, claim: withoutLegacyLook(t.claim) }));
  }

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
      <Button variant="primary" busy={saving} disabled={!dirty || bgUpload.busy || dropsUpload.busy} onClick={save} className="flex-1" title="Saves this keystone's items and pages together. Members see it at once.">Save customization</Button>
      <Button title="Go back to what was last saved." disabled={!dirty || saving} onClick={() => { setTheme(keystone.theme ?? {}); setError(null); bgUpload.setError(null); dropsUpload.setError(null); }}>Reset</Button>
    </>
  );
  const card = { status, statusTone, actions };
  // Items: how the keystone and its drop cards look, the same on every page.
  const keystoneLookChanged = !!theme.look || theme.claim?.artwork?.radius !== undefined || theme.claim?.artwork?.shadow !== undefined || !!theme.claim?.dial;
  const dropLookChanged = DROP_LOOK.some((k) => dropsLook?.[k] !== undefined);
  // Pages: the claim screen's and the Drops window's own layout, background and text.
  const claimPageChanged =
    !!theme.claim?.backgroundColor || theme.claim?.dim !== undefined || theme.claim?.opacity !== undefined || theme.claim?.saturation !== undefined || !!theme.claim?.text?.color ||
    ["size", "position", "x", "y"].some((k) => theme.claim?.artwork?.[k as "size"] !== undefined);
  const dropPageChanged = !!dropsLook && Object.keys(dropsLook).some((k) => !DROP_LOOK.includes(k as (typeof DROP_LOOK)[number]));
  /** Back to standard for one side of the drops style: the cards' look, or the window's own settings. */
  const resetDrops = (lookFields: boolean) => {
    const rest = Object.fromEntries(Object.entries(dropsLook ?? {}).filter(([k]) => DROP_LOOK.includes(k as (typeof DROP_LOOK)[number]) !== lookFields)) as DropsStyle;
    setDrops({ style: Object.keys(rest).length ? rest : null });
  };
  const sampleBanner = memberDrops.find((d) => d.banner)?.banner ?? keystone.theme?.gallery?.banner;

  const items = (
    <>
      <ItemCard
        id="customize-keystone-item"
        title="Keystone artwork"
        caption="Claim screen · My Keystones"
        help="Corners, shadow and dial, the same on every page. On the claim screen the dial lights up when the member can act."
        {...card}
        item={() => <KeystoneItem keystone={keystone} look={look} />}
        controls={
          <StyleControls
            onReset={keystoneLookChanged ? () => setLook(null) : undefined}
            groups={[
              {
                title: "Keystone",
                fields: [
                  { label: "Shadow", value: look.shadow, unit: "%", ...STYLE_LIMITS.shadow, onChange: (v) => setLook({ shadow: v }) },
                  { label: "Corner radius", value: look.radius, unit: "px", ...STYLE_LIMITS.keystoneRadius, onChange: (v) => setLook({ radius: v }) },
                ],
              },
              dialGroup(look, theme.look ?? legacyLook(theme.claim), RING_STANDARD, setLook),
            ]}
          />
        }
      />
      <ItemCard
        id="customize-drop-item"
        title="Drop cards"
        caption="Drops window"
        help="Shape, corners, shadow and dial, the same on every page. Card media is each drop's banner (Drops tab)."
        direction="column"
        {...card}
        item={() => <DropItem look={cards} banner={sampleBanner} palette={keystone.palette} />}
        controls={
          <StyleControls
            onReset={dropLookChanged ? () => resetDrops(true) : undefined}
            groups={[
              {
                title: "Card",
                fields: [
                  {
                    label: "Shape",
                    choice: cards.cardShape,
                    standard: STYLE_LIMITS.cardShape.standard,
                    options: [{ value: "3:1", label: "3:1" }, { value: "2:1", label: "2:1" }, { value: "1:1", label: "1:1" }],
                    onChoice: (v) => setCards({ cardShape: v === "2:1" || v === "1:1" ? v : "3:1" }),
                  },
                  { label: "Shadow", value: cards.cardShadow, unit: "%", ...STYLE_LIMITS.cardShadow, onChange: (v) => setCards({ cardShadow: v }) },
                  { label: "Corner radius", value: cards.cardRadius, unit: "px", ...STYLE_LIMITS.cardRadius, onChange: (v) => setCards({ cardRadius: v }) },
                ],
              },
              dialGroup(cards, dropsLook, RING_STANDARD, setCards),
            ]}
          />
        }
      />
    </>
  );

  const pages = (
    <>
      <PhoneCard
        id="customize-look"
        title="Claim Screen"
        caption="Member preview · Claim screen"
        help={`What members see when they tap their item. Click the preview or drop a file on it to set the background: PNG, JPG, WebP, GIF, AVIF, or MP4/WebM up to ${VIDEO_MAX_SECONDS} s and ${MEDIA_MAX_BYTES / (1024 * 1024)} MB. 9:16 works best.`}
        {...card}
        controls={
          <StyleControls
            onReset={
              claimPageChanged
                ? () => patchClaim((c) => ({
                    ...c, backgroundColor: undefined, dim: undefined, opacity: undefined, saturation: undefined,
                    // Keeps older corners/shadow saved here: they belong to the keystone's look.
                    artwork: c.artwork && (c.artwork.radius !== undefined || c.artwork.shadow !== undefined) ? { radius: c.artwork.radius, shadow: c.artwork.shadow } : undefined,
                    text: c.text && { ...c.text, color: undefined },
                  }))
                : undefined
            }
            groups={[
              {
                title: "Layout",
                fields: [
                  { label: "Keystone size", value: style.artwork.size, unit: "%", ...L.size, standard: 50, onChange: (v) => setClaim("artwork", { size: v }) },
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
        help={`Shown when a member can open two or more drops. Background: PNG, JPG, WebP, GIF, AVIF, or MP4/WebM up to ${VIDEO_MAX_SECONDS} s; without one it uses the claim screen's.`}
        {...card}
        controls={
          <StyleControls
            onReset={dropPageChanged ? () => resetDrops(false) : undefined}
            groups={[
              {
                title: "Layout",
                fields: [
                  { label: "Card size", value: cards.cardSize, unit: "%", ...STYLE_LIMITS.cardSize, onChange: (v) => setCards({ cardSize: v }) },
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
    </>
  );

  return children({ items, pages });
}

/** The drop card fields that are its look (the same on every page); the rest are the Drops window's own. */
const DROP_LOOK = ["cardShape", "cardShadow", "cardRadius", "ringStyle", "ringColor", "ringOpacity", "ringWidth", "ringGap"] as const;

/** The keystone artwork as it rests on any page: its corners, shadow and dial. */
function KeystoneItem({ keystone, look }: { keystone: Keystone; look: KeystoneLookFields }) {
  const ring = ringCss(look);
  return (
    <div className="relative" style={{ width: 92 }}>
      <div className="overflow-hidden" style={{ borderRadius: look.radius, boxShadow: keystoneShadow(look.shadow) }}>
        <TokenCard keystone={keystone} />
      </div>
      {ring && <span aria-hidden className="pointer-events-none absolute" style={ring} />}
    </div>
  );
}

/** One drop card: a drop's banner (else the keystone's colors) at the card's shape, corners, shadow and dial. */
function DropItem({ look, banner, palette }: { look: Required<DropsStyle>; banner?: ThemeMedia; palette: [string, string] }) {
  return (
    <div
      className="overflow-hidden"
      style={{ width: 200, aspectRatio: dropAspect(look.cardShape), maxHeight: 110, borderRadius: look.cardRadius, background: `linear-gradient(135deg, ${palette[0]}, ${palette[1]})`, ...ringOutline(look, keystoneShadow(look.cardShadow)) }}
    >
      {banner && <MediaView media={banner} className="h-full w-full object-cover" />}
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
