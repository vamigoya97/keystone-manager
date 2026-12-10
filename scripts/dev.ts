/**
 * `npm run dev`: start the local Postgres (unless it's already running), then
 * `next dev`. With .env.development.local pointing DATABASE_URL at it,
 * localhost never writes to the live database. Ctrl+C stops both.
 *
 * Fill or refresh it with a copy of the live data: `npm run db:copy-live`.
 */
import { spawn } from "child_process";
import { existsSync } from "fs";
import { LOCAL_PORT, localDbRunning, startLocalDb } from "./local-db";

let stopDb: (() => Promise<void>) | null = null;
if (!existsSync(".env.development.local")) {
  console.warn("No .env.development.local: localhost will use the database in .env.local.");
} else if (await localDbRunning()) {
  console.log(`Local Postgres already running on localhost:${LOCAL_PORT}.`);
} else {
  stopDb = await startLocalDb();
  console.log(`Local Postgres started on localhost:${LOCAL_PORT} (data in data/postgres).`);
}

const next = spawn("npx", ["next", "dev", ...process.argv.slice(2)], { stdio: "inherit" });

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  next.kill("SIGINT");
  await stopDb?.().catch(() => {});
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
next.on("exit", (code) => stop(code ?? 0));
