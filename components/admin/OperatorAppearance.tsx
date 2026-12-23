"use client";

import { useState, type ReactNode } from "react";
import type { Keystone, Operator, ThemeMedia } from "@/lib/keystones";
import TokenCard from "@/components/nfc/TokenCard";
import { MEDIA_MAX_BYTES, VIDEO_MAX_SECONDS } from "@/lib/theme";
import { MediaView } from "@/components/nfc/themed";
import { isDark } from "@/components/nfc/plate";
import { Button, useAdminApi } from "./ui";
import StyleControls, { type StyleGroup } from "./StyleControls";
import { DropTarget, ItemCard, PhoneCard } from "./PhoneCard";
import { STYLE_LIMITS, borderCss, iconShadow, keystoneShadow, keystonesStyle, menuStyle, ringCss, saturationFilter, type KeystonesStyle, type MenuStyle } from "@/lib/appearance";
import { resolveLook } from "@/lib/theme";
import { acceptFor, useMediaUpload } from "./MediaPicker";

// The previews are smaller than a phone; these map real sizes onto them.
/** The phone preview against a real phone (252px for ~390px). */
const ICON_PREVIEW = 0.65;
/** The middle icon of the Operators row, px at full size (OperatorsPage ICON_ON). */
const ROW_ICON = 72;
const TILE_PREVIEW = 150 / STYLE_LIMITS.keystoneSize.standard;
/** The console's phone preview, in px; position shifts are % of these. */
const PHONE_W = 252;
const PHONE_H = 460;
/** Each page's standard colors: Main Menu is dark; My Keystones is light until it has a background. */
const MENU_PAGE = "#0E0E0E";
const LIGHT_PAGE = "#E5E5E2";
const LIGHT_INK = "#F2F2F0";
const DARK_INK = "#161616";

/** Background and Text: the same on every screen. */
function pageGroups(
  look: { backgroundColor: string; textColor: string; opacity: number; saturation: number; dim: number },
  standard: { page: string; ink: string },
  set: (patch: { backgroundColor?: string; textColor?: string; opacity?: number; saturation?: number; dim?: number }) => void
): StyleGroup[] {
  return [
    {
      title: "Background",
      fields: [
        { label: "Color", color: look.backgroundColor || undefined, standard: standard.page, onColor: (c) => set({ backgroundColor: c }) },
        { label: "Opacity", value: look.opacity, unit: "%", ...STYLE_LIMITS.opacity, onChange: (v) => set({ opacity: v }) },
        { label: "Saturation", value: look.saturation, unit: "%", ...STYLE_LIMITS.saturation, onChange: (v) => set({ saturation: v }) },
        { label: "Darken", value: look.dim, unit: "%", ...STYLE_LIMITS.dim, onChange: (v) => set({ dim: v }) },
      ],
    },
    { title: "Text", fields: [{ label: "Color", color: look.textColor || undefined, standard: standard.ink, onColor: (c) => set({ textColor: c }) }] },
  ];
}


/**
 * Operator-wide artwork, independent of the theme on any single keystone, as two
 * member previews that are also the editors: Main Menu (Operators) and this
 * operator's My Keystones page. Click or drop onto the circle for the round
 * icon, anywhere else for that page's background. Operators falls back to the
 * My Keystones background until it has one of its own.
 */
export default function OperatorAppearance({ operator, keystones, onSaved, children }: {
  operator: Operator;
  keystones: Omit<Keystone, "gallery">[];
  onSaved: (op: Operator) => void;
  /** Lays out the item card (the logo) and the page cards (AdminApp puts them under Items and Pages). */
  children: (parts: { items: ReactNode; pages: ReactNode }) => ReactNode;
}) {
  const api = useAdminApi();
  const [icon, setIcon] = useState(operator.appearance?.icon);
  const [background, setBackground] = useState(operator.appearance?.background);
  // Operators (Main Menu) background; when unset, Operators shows the My Keystones one.
  const [menuBackground, setMenuBackground] = useState(operator.appearance?.menuBackground);
  const [menuLook, setMenuLook] = useState<MenuStyle | undefined>(operator.appearance?.menuStyle);
  const [keystonesLook, setKeystonesLook] = useState<KeystonesStyle | undefined>(operator.appearance?.keystonesStyle);
  const menu = menuStyle(menuLook);
  const tiles = keystonesStyle(keystonesLook);
  const setMenu = (patch: Partial<MenuStyle>) => setMenuLook({ ...menuLook, ...patch });
  // The logo's look (an item) vs the Main Menu page's own settings.
  const ICON_LOOK = ["iconShadow", "iconRadius", "iconBorderWidth", "iconBorderColor"];
  const menuIconChanged = ICON_LOOK.some((k) => menuLook?.[k as keyof MenuStyle] !== undefined);
  const menuPageChanged = !!menuLook && Object.keys(menuLook).some((k) => !ICON_LOOK.includes(k));
  const resetMenu = (logoFields: boolean) => {
    const rest = Object.fromEntries(Object.entries(menuLook ?? {}).filter(([k]) => ICON_LOOK.includes(k) !== logoFields)) as MenuStyle;
    setMenuLook(Object.keys(rest).length ? rest : undefined);
  };
  const setTiles = (patch: Partial<KeystonesStyle>) => setKeystonesLook({ ...keystonesLook, ...patch });
  // My Keystones ink, as members see it: the operator's text color, else light over a dark page or a strong background.
  const tilesPage = tiles.backgroundColor || LIGHT_PAGE;
  const tilesInk = tiles.textColor || (isDark(tilesPage) || (!!background && tiles.opacity >= 50) ? LIGHT_INK : DARK_INK);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const saved = operator.appearance;
  const sameStyle = (a?: object, b?: object) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
  const dirty =
    icon?.src !== saved?.icon?.src ||
    background?.src !== saved?.background?.src ||
    menuBackground?.src !== saved?.menuBackground?.src ||
    !sameStyle(menuLook, saved?.menuStyle) ||
    !sameStyle(keystonesLook, saved?.keystonesStyle);

  const endpoint = `/api/admin/operators/${encodeURIComponent(operator.id)}/media`;
  const iconUpload = useMediaUpload({ endpoint, slot: "icon", imageOnly: true }, (m) => { setIcon(m); setSaveError(""); });
  const bgUpload = useMediaUpload({ endpoint, slot: "background" }, (m) => { setBackground(m); setSaveError(""); });
  const menuUpload = useMediaUpload({ endpoint, slot: "background" }, (m) => { setMenuBackground(m); setSaveError(""); });
  const error = iconUpload.error || bgUpload.error || menuUpload.error || saveError;

  async function save() {
    setBusy(true); setSaveError("");
    try {
      const updated = await api<Operator>(`/api/admin/operators/${encodeURIComponent(operator.id)}`, { method: "PATCH", json: { appearance: { icon: icon ?? null, background: background ?? null, menuBackground: menuBackground ?? null, menuStyle: menuLook ?? null, keystonesStyle: keystonesLook ?? null } } });
      onSaved(updated);
    } catch (err) { setSaveError(err instanceof Error ? err.message : "Could not save appearance"); }
    finally { setBusy(false); }
  }
  function reset() {
    setIcon(saved?.icon); setBackground(saved?.background); setMenuBackground(saved?.menuBackground);
    setMenuLook(saved?.menuStyle); setKeystonesLook(saved?.keystonesStyle);
    setSaveError(""); iconUpload.setError(null); bgUpload.setError(null); menuUpload.setError(null);
  }

  const status = error || (dirty ? "Unsaved changes" : "Saved");
  const statusTone = error ? "text-rose" : dirty ? "text-amber" : "text-muted-foreground";
  const actions = (
    <>
      <Button variant="primary" busy={busy} disabled={!dirty || iconUpload.busy || bgUpload.busy || menuUpload.busy} onClick={save} className="flex-1" title="Saves the logo, Main Menu and My Keystones together, for all of this operator's keystones.">Save appearance</Button>
      <Button title="Go back to what was last saved." disabled={!dirty || busy} onClick={reset}>Reset</Button>
    </>
  );
  /** A preview's background: what members see, and the drop target that sets this page's own media. */
  const backgroundSlot = ({ shown, own, upload, onRemove, label, emptyHint, hint, saturation, opacity, dim, color }: {
    shown?: ThemeMedia; own?: ThemeMedia; upload: ReturnType<typeof useMediaUpload>; onRemove: () => void; label: string; emptyHint?: string; hint: string; saturation: number; opacity: number; dim: number; color: string;
  }) => (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: color }} />
      {shown && (
        <div className="pointer-events-none absolute inset-0" style={{ filter: saturationFilter(saturation), opacity: opacity / 100 }}>
          <MediaView key={shown.src} media={shown} className="h-full w-full object-cover" />
        </div>
      )}
      {shown && dim > 0 && <div aria-hidden className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: dim / 100 }} />}
      <DropTarget
        label={label}
        hasMedia={!!own}
        emptyHint={emptyHint}
        accept={acceptFor(false)}
        upload={upload}
        onRemove={onRemove}
        className="absolute inset-0"
        hintClassName={hint}
        removeClassName="right-3 top-3"
      />
    </>
  );

  const logo = (
    <ItemCard
      id="appearance-logo-item"
      title="Operator logo"
      caption="Main Menu"
      help="PNG, JPG, WebP, GIF or AVIF · Click or drop on the preview. Corners, shadow and border, the same wherever the logo appears."
      status={status}
      statusTone={statusTone}
      actions={actions}
      item={() => (
        <span className="flex items-center justify-center overflow-hidden bg-white/5" style={{ width: ROW_ICON, height: ROW_ICON, borderRadius: `${menu.iconRadius}%`, border: borderCss(menu.iconBorderWidth, menu.iconBorderColor), boxShadow: iconShadow(menu.iconShadow, 0.35) }}>
          {icon && <MediaView media={icon} className="h-full w-full object-cover" />}
        </span>
      )}
      controls={
        <StyleControls
          onReset={menuIconChanged ? () => resetMenu(true) : undefined}
          groups={[
            {
              title: "Logo",
              fields: [
                { label: "Shadow", value: menu.iconShadow, unit: "%", ...STYLE_LIMITS.shadow, onChange: (v) => setMenu({ iconShadow: v }) },
                { label: "Corner radius", value: menu.iconRadius, unit: "%", ...STYLE_LIMITS.iconRadius, onChange: (v) => setMenu({ iconRadius: v }) },
                { label: "Border width", value: menu.iconBorderWidth, unit: "px", ...STYLE_LIMITS.borderWidth, onChange: (v) => setMenu({ iconBorderWidth: v }) },
                { label: "Border color", color: menuLook?.iconBorderColor, standard: STYLE_LIMITS.borderColor.standard, onColor: (c) => setMenu({ iconBorderColor: c }) },
              ],
            },
          ]}
        />
      }
    >
      <DropTarget
        label="logo"
        hasMedia={!!icon}
        accept={acceptFor(true)}
        upload={iconUpload}
        onRemove={() => setIcon(undefined)}
        className="absolute inset-0"
        hintClassName="left-1/2 top-4 -translate-x-1/2"
        removeClassName="right-3 top-3"
      />
    </ItemCard>
  );

  return children({
    items: logo,
    pages: (
    <>
      <PhoneCard
        id="appearance-main-menu"
        title="Main Menu"
        caption="Member preview · Operators"
        help={`Where members pick an operator. Click the preview or drop a file on it to set the background: PNG, JPG, WebP, GIF, AVIF, or MP4/WebM up to ${VIDEO_MAX_SECONDS} s and ${MEDIA_MAX_BYTES / (1024 * 1024)} MB.`}
        status={status}
        statusTone={statusTone}
        actions={actions}
        controls={
          <StyleControls
            onReset={menuPageChanged ? () => resetMenu(false) : undefined}
            groups={[
              ...pageGroups(menu, { page: MENU_PAGE, ink: LIGHT_INK }, setMenu),
            ]}
          />
        }
      >
        {backgroundSlot({
          shown: menuBackground ?? background,
          own: menuBackground,
          upload: menuUpload,
          onRemove: () => setMenuBackground(undefined),
          label: "Operators background",
          // Nothing of its own yet: it borrows the My Keystones background.
          emptyHint: background ? "Same as My Keystones · Upload own" : undefined,
          // At the top: the round icon sits at the bottom.
          hint: "top-4 left-1/2 -translate-x-1/2",
          saturation: menu.saturation,
          opacity: menu.opacity,
          dim: menu.dim,
          color: menu.backgroundColor || MENU_PAGE,
        })}
        {/* Round icon: in the row at the bottom, like on Operators (the middle one). */}
        <DropTarget
          label="round icon"
          hasMedia={!!icon}
          accept={acceptFor(true)}
          upload={iconUpload}
          onRemove={() => setIcon(undefined)}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{
            left: "50%",
            top: PHONE_H - 68,
            width: ROW_ICON * ICON_PREVIEW,
            height: ROW_ICON * ICON_PREVIEW,
            borderRadius: `${menu.iconRadius}%`,
          }}
          hintClassName="left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          removeClassName="-right-1 top-1"
        >
          <span className="flex size-full items-center justify-center overflow-hidden bg-white/5" style={{ borderRadius: `${menu.iconRadius}%`, border: borderCss(menu.iconBorderWidth, menu.iconBorderColor, ICON_PREVIEW), boxShadow: iconShadow(menu.iconShadow, 0.35 * ICON_PREVIEW) }}>
            {icon && <MediaView media={icon} className="h-full w-full object-cover" />}
          </span>
        </DropTarget>
      </PhoneCard>

      <PhoneCard
        id="appearance-my-keystones"
        title="My Keystones"
        caption="Member preview · My Keystones"
        help={`Every keystone of yours a member holds. Background: PNG, JPG, WebP, GIF, AVIF, or MP4/WebM up to ${VIDEO_MAX_SECONDS} s and ${MEDIA_MAX_BYTES / (1024 * 1024)} MB. Each keystone's corners, shadow and dial are set under Items (Keystone artwork), the same on every page.`}
        status={status}
        statusTone={statusTone}
        actions={actions}
        controls={
          <StyleControls
            onReset={keystonesLook ? () => setKeystonesLook(undefined) : undefined}
            groups={[
              {
                title: "Layout",
                fields: [
                  { label: "Size", value: tiles.keystoneSize, unit: "px", ...STYLE_LIMITS.keystoneSize, onChange: (v) => setTiles({ keystoneSize: v }) },
                  {
                    label: "Direction",
                    choice: tiles.keystonesDirection,
                    standard: STYLE_LIMITS.keystonesDirection.standard,
                    options: [{ value: "column", label: "Column" }, { value: "row", label: "Row" }],
                    onChoice: (v) => setTiles({ keystonesDirection: v === "row" ? "row" : "column" }),
                  },
                  { label: "X (left ↔ right)", value: tiles.keystonesX, unit: "%", ...STYLE_LIMITS.keystonesX, onChange: (v) => setTiles({ keystonesX: v }) },
                  { label: "Y (up ↕ down)", value: tiles.keystonesY, unit: "%", ...STYLE_LIMITS.keystonesY, onChange: (v) => setTiles({ keystonesY: v }) },
                  { label: "Padding", value: tiles.keystonesPadding, unit: "px", ...STYLE_LIMITS.keystonesPadding, standard: STYLE_LIMITS.keystonesPadding[tiles.keystonesDirection], onChange: (v) => setTiles({ keystonesPadding: v }) },
                  { label: "Spacing", value: tiles.keystonesGap, unit: "px", ...STYLE_LIMITS.keystonesGap, standard: STYLE_LIMITS.keystonesGap[tiles.keystonesDirection], onChange: (v) => setTiles({ keystonesGap: v }) },
                ],
              },
              ...pageGroups(tiles, { page: LIGHT_PAGE, ink: background ? LIGHT_INK : DARK_INK }, setTiles),
            ]}
          />
        }
      >
        {backgroundSlot({
          shown: background,
          own: background,
          upload: bgUpload,
          onRemove: () => setBackground(undefined),
          label: "My Keystones background",
          hint: "left-1/2 top-4 -translate-x-1/2",
          saturation: tiles.saturation,
          opacity: tiles.opacity,
          dim: tiles.dim,
          color: tiles.backgroundColor || LIGHT_PAGE,
        })}
        {/* The page as members see it: keystones in a column or a row, back arrow bottom right. */}
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-x-0 bottom-0 flex items-center overflow-hidden ${tiles.keystonesDirection === "row" ? "top-0 flex-row justify-center" : "top-14 flex-col"}`}
          style={{
            gap: tiles.keystonesGap * TILE_PREVIEW,
            paddingInline: tiles.keystonesPadding * TILE_PREVIEW,
            translate: `${(tiles.keystonesX * PHONE_W) / 100}px ${(tiles.keystonesY * PHONE_H) / 100}px`,
          }}
        >
          {keystones.length === 0 ? (
            <p className="mt-16 px-6 text-center text-[12px] opacity-70" style={{ color: tilesInk }}>No keystones yet</p>
          ) : (
            keystones.slice(0, 3).map((k) => {
              // Each keystone's own look (its Customize tab), as members see it here and on its claim screen.
              const look = resolveLook(k.theme);
              const ring = ringCss(look, TILE_PREVIEW);
              return (
                <div key={k.slug} className="relative shrink-0" style={{ width: tiles.keystoneSize * TILE_PREVIEW }}>
                  <div className="overflow-hidden" style={{ borderRadius: look.radius * TILE_PREVIEW, boxShadow: keystoneShadow(look.shadow, TILE_PREVIEW) }}>
                    <TokenCard keystone={k} />
                  </div>
                  {ring && <span className="absolute" style={ring} />}
                </div>
              );
            })
          )}
        </div>
        <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 flex size-8 items-center justify-center" style={{ color: tilesInk }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className="size-5 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.55))_drop-shadow(0_3px_10px_rgba(0,0,0,0.45))]"><path d="m12 5-7 7 7 7M5 12h14" /></svg>
        </span>
      </PhoneCard>
    </>
    ),
  });
}
