import assert from "node:assert/strict";
import { test } from "node:test";
import { borderCss, iconShadow, keystoneLook, keystoneShadow, keystonesStyle, menuStyle, ringCss, sanitizeKeystoneLook, sanitizeKeystonesStyle, sanitizeMenuStyle, saturationFilter } from "../lib/appearance";

test("operators without styling keep the standard look", () => {
  assert.deepEqual(menuStyle(undefined), { iconSize: 232, iconShadow: 50, saturation: 100, opacity: 100, dim: 0, iconBorderWidth: 0, iconBorderColor: "#FFFFFF", iconRadius: 50, iconX: 0, iconY: 0, backgroundColor: "", textColor: "" });
  assert.deepEqual(keystonesStyle({}), { keystoneSize: 208, saturation: 100, opacity: 100, dim: 0, keystonesX: 0, keystonesY: 0, keystonesDirection: "column", keystonesGap: 32, keystonesPadding: 16, backgroundColor: "", textColor: "" });
  // A row has its own standard spacing and padding.
  assert.equal(keystonesStyle({ keystonesDirection: "row" }).keystonesGap, 24);
  assert.equal(keystonesStyle({ keystonesDirection: "row" }).keystonesPadding, 24);
  assert.equal(borderCss(0, "#FFFFFF"), undefined);
  // Standard strength reproduces the shadows the pages used before these settings.
  assert.equal(iconShadow(50), "0 4px 12px 0px rgba(0,0,0,0.35), 0 28px 70px -10px rgba(0,0,0,0.75)");
  assert.equal(keystoneShadow(50), "0 2px 6px 0px rgba(0,0,0,0.22), 0 20px 44px -10px rgba(0,0,0,0.6)");
  assert.equal(saturationFilter(100), undefined);
});

test("shadow strength: 0 removes it, higher darkens without passing opaque", () => {
  assert.equal(keystoneShadow(0), "none");
  assert.match(iconShadow(100), /rgba\(0,0,0,1\)/);
  assert.equal(saturationFilter(0), "saturate(0)");
  assert.equal(saturationFilter(150), "saturate(1.5)");
});

test("submitted styling is clamped to the limits and unknown fields dropped", () => {
  assert.deepEqual(sanitizeMenuStyle({ iconSize: 9999, iconShadow: -5, saturation: 120.6, extra: "x" }), { iconSize: 320, iconShadow: 0, saturation: 121 });
  assert.deepEqual(sanitizeKeystonesStyle({ keystoneSize: 10, keystoneShadow: "50", saturation: Infinity }), { keystoneSize: 120 });
  assert.deepEqual(sanitizeKeystonesStyle({ keystonesGap: 99, keystonesPadding: -4, backgroundColor: "#0e0e0e", textColor: "red" }), { keystonesGap: 64, keystonesPadding: 0, backgroundColor: "#0E0E0E" });
  assert.equal(sanitizeMenuStyle({}), undefined);
  assert.equal(sanitizeKeystonesStyle([1, 2]), undefined);
  assert.equal(sanitizeMenuStyle("big"), undefined);
});

test("borders and opacity: colors must be #RRGGBB, sizes clamp", () => {
  assert.deepEqual(sanitizeMenuStyle({ iconBorderWidth: 40, iconBorderColor: "#ff00aa", iconRadius: 80, opacity: -1 }), { opacity: 0, iconBorderWidth: 12, iconBorderColor: "#FF00AA", iconRadius: 50 });
  // The keystone border is gone (the dial is the edge), and corners, shadow and dial are the keystone's own now: My Keystones drops them.
  assert.equal(sanitizeKeystonesStyle({ keystoneBorderWidth: 4, keystoneBorderColor: "#FF0000", keystoneRadius: 24, keystoneShadow: 10, ringStyle: "line" }), undefined);
  assert.equal(borderCss(4, "#FF00AA"), "4px solid #FF00AA");
  assert.equal(borderCss(1, "#000000", 0.5), "1px solid #000000");
});

test("backgrounds are never darkened unless the operator chooses it", () => {
  assert.equal(menuStyle({}).dim, 0);
  assert.equal(keystonesStyle({}).dim, 0);
  assert.deepEqual(sanitizeMenuStyle({ dim: 140 }), { dim: 100 });
  assert.deepEqual(sanitizeKeystonesStyle({ dim: 35 }), { dim: 35 });
});

test("Keystone look: 10 px corners, a soft shadow and the hug + light halo dial by default, on every page", () => {
  assert.deepEqual(keystoneLook({}), { radius: 10, shadow: 50, ringStyle: "glow", ringColor: "#FFFFFF", ringOpacity: 45, ringWidth: 1, ringGap: 0 });
  assert.deepEqual(ringCss(keystoneLook({})), { inset: -1, borderRadius: 11, border: "1px solid rgba(255,255,255,0.45)", boxShadow: "0 0 6px rgba(255,255,255,0.54)" });
  assert.equal(ringCss(keystoneLook({ ringStyle: "none" })), null);
  assert.equal(ringCss(keystoneLook({ ringOpacity: 0 })), null);
  assert.equal(ringCss(keystoneLook({ ringGap: 2 }))!.inset, -3);
  assert.equal(ringCss(keystoneLook({ ringStyle: "line" }))!.boxShadow, undefined);
  assert.match(String(ringCss(keystoneLook({ ringStyle: "keyline" }))!.boxShadow), /inset 0 0 0 1px rgba\(0,0,0,0.315\)/);
  assert.deepEqual(
    sanitizeKeystoneLook({ ringStyle: "sparkle", ringColor: "#c9a86a", ringOpacity: 140, ringWidth: 0, ringGap: 30, radius: 99, shadow: true, nope: 1 }),
    { radius: 48, shadow: 50, ringColor: "#C9A86A", ringOpacity: 100, ringWidth: 1, ringGap: 12 },
  );
  assert.equal(sanitizeKeystoneLook({}), undefined);
});

test("Drop banners: the standard dial on the card itself, kept with the card's shadow; operators can change it", async () => {
  const { dropsStyle, ringOutline, sanitizeDropsStyle } = await import("../lib/appearance");
  const look = dropsStyle({});
  assert.deepEqual(ringOutline(look, keystoneShadow(look.cardShadow)), { outline: "1px solid rgba(255,255,255,0.45)", outlineOffset: 0, boxShadow: "0 0 6px rgba(255,255,255,0.54)" });
  assert.deepEqual(ringOutline(dropsStyle({ ringStyle: "none" }), "0 1px 2px black"), { boxShadow: "0 1px 2px black" });
  assert.equal(ringOutline(dropsStyle({ ringStyle: "line", ringGap: 3 }), "0 1px 2px black").boxShadow, "0 1px 2px black");
  assert.deepEqual(sanitizeDropsStyle({ ringStyle: "keyline", ringOpacity: 300, ringColor: "gold" }), { ringStyle: "keyline", ringOpacity: 100 });
});
