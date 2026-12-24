import assert from "node:assert/strict";
import { test } from "node:test";
import { isOperator } from "../lib/auth";

test("only a listed email opens the console", () => {
  process.env.OPERATOR_EMAILS = "ops@example.com, Other@example.com";
  const user = { userId: "u", wallets: [] };
  assert.ok(isOperator({ ...user, email: "ops@example.com" }));
  assert.ok(isOperator({ ...user, email: "other@example.com" }));
  assert.ok(!isOperator({ ...user, email: "member@example.com" }));
  assert.ok(!isOperator({ ...user, phone: "+15555550100" }));
  // Existing operators have both on one account: they must keep their access.
  assert.ok(isOperator({ ...user, email: "ops@example.com", phone: "+15555550100" }));
});
