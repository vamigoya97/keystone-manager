import assert from "node:assert/strict";
import { test } from "node:test";
import { linkLock, type Keystone } from "../lib/keystones";

const base = { token: { standard: "erc721", symbol: "T", minBalance: "1" } } as Pick<Keystone, "token" | "chipsIssuedAt" | "chipScope" | "previousSlugs">;

test("a keystone's link stays editable until chips, members or a contract depend on it", () => {
  assert.equal(linkLock(base), null);
  assert.match(linkLock({ ...base, chipsIssuedAt: "2026-12-10T00:00:00.000Z" })!, /Chip links/);
  assert.match(linkLock(base, 1)!, /claimed/);
  assert.match(linkLock({ ...base, token: { ...base.token, deployTx: "0xabc" } })!, /contract/);
  // Renamed under the old rules: chips may use the earlier link.
  assert.match(linkLock({ ...base, chipScope: "old", previousSlugs: ["old"] })!, /earlier link/);
});

test("holders without a claim record get a per-wallet chip id that reads as not linked", async () => {
  const { unlinkedChip, chipLinked } = await import("../lib/keystones");
  const id = unlinkedChip("0xABCdef0000000000000000000000000000000001");
  assert.equal(id, "unlinked:0xabcdef0000000000000000000000000000000001");
  assert.equal(chipLinked(id), false);
  assert.equal(chipLinked("SAHAR0001"), true);
  assert.notEqual(unlinkedChip("0x1"), unlinkedChip("0x2"));
});
