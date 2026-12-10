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
