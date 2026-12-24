import assert from "node:assert/strict";
import { test } from "node:test";
import { chipDeleted, liveChips, runChipIds, toPublic, type Keystone } from "../lib/keystones";

test("a run's chip IDs count up from its start", () => {
  assert.deepEqual(runChipIds({ prefix: "GEN-", start: 9, count: 3 }), ["GEN-0009", "GEN-0010", "GEN-0011"]);
});

test("member pages never get the operator's link records", () => {
  const k = { slug: "k", gallery: [], chipRuns: [{ prefix: "K-", start: 1, count: 1, baseUrl: "", createdAt: "" }], chipsSet: { "K-0001": "x" }, chipsDeleted: { "K-0002": "x" } } as unknown as Keystone;
  const pub = toPublic(k);
  assert.ok(!("chipRuns" in pub) && !("chipsSet" in pub) && !("chipsDeleted" in pub));
});

const run = (start: number, count: number, createdAt: string, baseUrl = "https://a.test") => ({ prefix: "K-", start, count, baseUrl, createdAt });

test("a deleted link leaves the list; the others stay", () => {
  const k = { chipRuns: [run(1, 3, "2026-01-01T00:00:00.000Z")], chipsDeleted: { "K-0002": "2026-01-02T00:00:00.000Z" } };
  assert.deepEqual(liveChips(k).map((c) => c.chipId), ["K-0001", "K-0003"]);
  assert.ok(chipDeleted(k, "K-0002"));
  assert.ok(!chipDeleted(k, "K-0001"));
  // Chips from before links were saved were never deleted.
  assert.ok(!chipDeleted(k, "OLD-0001"));
});

test("making a deleted link again brings it back with the new batch's site", () => {
  const k = {
    chipRuns: [run(1, 3, "2026-01-01T00:00:00.000Z"), run(1, 4, "2026-01-03T00:00:00.000Z", "https://b.test")],
    chipsDeleted: { "K-0002": "2026-01-02T00:00:00.000Z" },
  };
  assert.ok(!chipDeleted(k, "K-0002"));
  assert.deepEqual(liveChips(k).map((c) => [c.chipId, c.run.baseUrl]).sort(), [
    ["K-0001", "https://a.test"], ["K-0002", "https://b.test"], ["K-0003", "https://a.test"], ["K-0004", "https://b.test"],
  ]);
});

test("a deleted link's tap is refused, though its signature is still right", async () => {
  process.env.TAP_SECRET = "test-secret";
  const { chipSignature, verifyTapRequest } = await import("../lib/tap");
  const k = { slug: "k", chipRuns: [run(1, 2, "2026-01-01T00:00:00.000Z")], chipsDeleted: { "K-0002": "2026-01-02T00:00:00.000Z" } } as unknown as Keystone;
  const tap = (c: string) => verifyTapRequest(k, { c, s: chipSignature("k", c) });
  assert.deepEqual(await tap("K-0001"), { ok: true, chipId: "K-0001" });
  assert.equal((await tap("K-0002")).ok, false);
});
