import assert from "node:assert/strict";
import { test } from "node:test";
import { LEGACY_NETWORK, WALLET_ENV_RE, deployableNetworks, operatorNetworks, tokenNetwork } from "../lib/networks";
import { clientsFor } from "../lib/wallet-client";

test("operators saved before networks keep the legacy network on PRIVATE_KEY, and nothing else", () => {
  const nets = operatorNetworks({});
  assert.deepEqual(nets[LEGACY_NETWORK], { enabled: true, wallet: "PRIVATE_KEY" });
  const other = LEGACY_NETWORK === "demo" ? "mainnet" : "demo";
  assert.deepEqual(nets[other], { enabled: false });
  assert.deepEqual(deployableNetworks({}), [LEGACY_NETWORK]);
});

test("saved network settings replace the defaults; mainnet is never on by default", () => {
  const op = { networks: { mainnet: { enabled: true, wallet: "WALLET_ACME_MAINNET" } } };
  assert.deepEqual(operatorNetworks(op).demo, { enabled: false });
  assert.deepEqual(deployableNetworks(op), ["mainnet"]);
  // A network switched on without a wallet can't deploy.
  assert.deepEqual(deployableNetworks({ networks: { demo: { enabled: true } } }), []);
  // Switched off but with a wallet: existing contracts keep signing, new deploys stop.
  assert.deepEqual(deployableNetworks({ networks: { demo: { enabled: false, wallet: "PRIVATE_KEY" } } }), []);
});

test("tokens without a network stay on the legacy network", () => {
  assert.equal(tokenNetwork({}), LEGACY_NETWORK);
  assert.equal(tokenNetwork({ network: "mainnet" }), "mainnet");
});

test("wallet variables can only name PRIVATE_KEY or WALLET_*, never other server secrets", () => {
  for (const ok of ["PRIVATE_KEY", "WALLET_ACME_MAINNET", "WALLET_1"]) assert.ok(WALLET_ENV_RE.test(ok), ok);
  for (const bad of ["PRIVY_APP_SECRET", "TAP_SECRET", "DATABASE_URL", "WALLET_", "wallet_acme", "WALLET_A-B", "PRIVATE_KEY_2"]) {
    assert.ok(!WALLET_ENV_RE.test(bad), bad);
  }
  assert.throws(() => clientsFor({ network: "demo", wallet: "TAP_SECRET" }), /isn't a wallet variable/);
});

test("a wallet whose variable is missing or malformed fails with an operator-facing message", () => {
  delete process.env.WALLET_TEST_MISSING;
  assert.throws(() => clientsFor({ network: "mainnet", wallet: "WALLET_TEST_MISSING" }), (e: Error & { userFacing?: boolean }) => {
    return e.userFacing === true && /isn't set on the server \(Mainnet wallet\)/.test(e.message);
  });
  process.env.WALLET_TEST_BAD = "not-a-key";
  assert.throws(() => clientsFor({ network: "demo", wallet: "WALLET_TEST_BAD" }), /isn't a valid private key/);
  // A well-formed key (a throwaway, never funded) signs as its own address on the requested chain.
  process.env.WALLET_TEST_OK = "0x" + "11".repeat(32);
  const { walletClient } = clientsFor({ network: "mainnet", wallet: "WALLET_TEST_OK" });
  assert.equal(walletClient.chain.id, 8453);
  assert.match(walletClient.account.address, /^0x[0-9a-fA-F]{40}$/);
});
