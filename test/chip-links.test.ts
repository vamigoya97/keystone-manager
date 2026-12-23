import assert from "node:assert/strict";
import { test } from "node:test";
import { runChipIds, toPublic, type Keystone } from "../lib/keystones";

test("a run's chip IDs count up from its start", () => {
  assert.deepEqual(runChipIds({ prefix: "GEN-", start: 9, count: 3 }), ["GEN-0009", "GEN-0010", "GEN-0011"]);
});

test("member pages never get the operator's link records", () => {
  const k = { slug: "k", gallery: [], chipRuns: [{ prefix: "K-", start: 1, count: 1, baseUrl: "", createdAt: "" }], chipsSet: { "K-0001": "x" } } as unknown as Keystone;
  const pub = toPublic(k);
  assert.ok(!("chipRuns" in pub) && !("chipsSet" in pub));
});
