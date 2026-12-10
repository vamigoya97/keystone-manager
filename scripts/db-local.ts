/**
 * Run the local Postgres on its own until Ctrl+C (`npm run dev` starts it
 * for you; this is for tests or scripts without the app).
 *
 *   npm run db:local
 *
 * localhost uses it through .env.development.local:
 *   DATABASE_URL=postgres://keystone:keystone@localhost:5433/keystone
 * and tests (this one gets wiped on every test run):
 *   TEST_DATABASE_URL=postgres://keystone:keystone@localhost:5433/keystone_test
 */
import { LOCAL_PORT, startLocalDb } from "./local-db";

const stopDb = await startLocalDb();
console.log(`Postgres 17 is running on localhost:${LOCAL_PORT} (data in data/postgres). Ctrl+C to stop.`);

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await stopDb();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
// Keep the process alive while the server runs.
setInterval(() => {}, 1 << 30);
