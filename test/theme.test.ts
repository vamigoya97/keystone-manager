import assert from "node:assert/strict";
import { test } from "node:test";
import { claimStyle, resolveLook, sanitizeTheme } from "../lib/theme";

test("keystones without claim styling keep the standard claim screen", () => {
  const s = claimStyle(undefined);
  assert.equal(s.opacity, 100);
  assert.equal(s.saturation, 100);
  assert.equal(s.dim, 0);
  assert.deepEqual(s.artwork, { size: 50, position: "center", x: 0, y: 0 });
});

test("corners, shadow and dial saved on the claim screen before carry over to the shared look", () => {
  assert.equal(resolveLook({ claim: { artwork: { shadow: true } } }).shadow, 50);
  assert.equal(resolveLook({ claim: { artwork: { shadow: false, radius: 4 } } }).radius, 4);
  assert.equal(resolveLook({ claim: { dial: { ringGap: 3 } }, look: { ringGap: 5 } }).ringGap, 5);
  // On save they move into theme.look and leave the claim screen.
  const t = sanitizeTheme({ claim: { artwork: { shadow: true, radius: 6, size: 60 }, dial: { ringStyle: "line" } } });
  assert.deepEqual(t.look, { radius: 6, shadow: 50, ringStyle: "line" });
  assert.deepEqual(t.claim, { artwork: { size: 60 } });
});

test("claim styling is clamped: opacity, saturation, shadow, border", () => {
  const c = sanitizeTheme({ claim: { opacity: 150, saturation: -3, artwork: { shadow: 70.4, borderWidth: 30, borderColor: "blue", size: 10, x: -90, y: 12 } } }).claim;
  assert.deepEqual(c, { opacity: 100, saturation: 0, artwork: { size: 25, x: -40, y: 12 } });
});

test("claim screen darkening goes from none up to black", () => {
  assert.equal(sanitizeTheme({ claim: { dim: 100 } }).claim?.dim, 100);
  assert.equal(sanitizeTheme({ claim: { dim: 140 } }).claim?.dim, 100);
});

test("drop vault look: kept within limits, junk dropped, nothing valid is undefined", async () => {
  const { sanitizeVaultLook } = await import("../lib/theme");
  assert.deepEqual(sanitizeVaultLook({ backgroundColor: "#0a0a0a", textColor: "#f5e6c8", opacity: 140, dim: -5, saturation: 50 }), {
    backgroundColor: "#0A0A0A",
    textColor: "#F5E6C8",
    opacity: 100,
    saturation: 50,
    dim: 0,
  });
  assert.deepEqual(sanitizeVaultLook({ background: { src: "ipfs://bafy", kind: "image" } })?.background?.src, "ipfs://bafy");
  assert.equal(sanitizeVaultLook({ backgroundColor: "black" }), undefined);
  assert.equal(sanitizeVaultLook(null), undefined);
});

test("claim wording is fixed: saved wording is dropped and ignored, alert colors stay", async () => {
  const { sanitizeTheme, resolveTheme } = await import("../lib/theme");
  const saved = sanitizeTheme({ claim: { alerts: { secure: "Claim it", vault: "Wait", color: "#abcdef" } } });
  assert.deepEqual(saved.claim?.alerts, { color: "#ABCDEF" });
  const old = { name: "K", description: "", theme: { claim: { alerts: { vault: "Wait" } } } } as any;
  assert.equal(resolveTheme(old).claim.vault, "Forging…");
});

test("Keystone look: the standard unless changed; saved values are clamped", () => {
  assert.deepEqual(resolveLook(undefined), { radius: 10, shadow: 50, ringStyle: "glow", ringColor: "#FFFFFF", ringOpacity: 45, ringWidth: 1, ringGap: 0 });
  assert.deepEqual(sanitizeTheme({ look: { ringStyle: "shadow", ringWidth: 9, ringColor: "#abcdef", nope: 1 } }).look, { ringStyle: "shadow", ringWidth: 4, ringColor: "#ABCDEF" });
  assert.equal(sanitizeTheme({ look: { ringStyle: "sparkle" } }).look, undefined);
});
