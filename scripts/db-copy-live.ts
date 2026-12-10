/**
 * Replace the local database's data with a copy of the live one.
 *
 *   npm run db:copy-live
 *
 * Reads DATABASE_URL from .env.local (the live database, only read) and writes
 * to the local Postgres (.env.development.local; started if it isn't running).
 * Everything in the local database is replaced in one transaction. It refuses
 * to write anywhere but localhost.
 */
import { readFileSync } from "fs";
import { parse } from "dotenv";
import pg from "pg";
import { LOCAL_DATABASE_URL, localDbRunning, startLocalDb } from "./local-db";

const live = parse(readFileSync(".env.local")).DATABASE_URL;
let local = LOCAL_DATABASE_URL;
try {
  local = parse(readFileSync(".env.development.local")).DATABASE_URL || local;
} catch {}

if (!live) throw new Error("DATABASE_URL isn't set in .env.local");
const host = new URL(local).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error(`Refusing to overwrite ${host}: the copy only goes to a local database`);
if (live === local) throw new Error("The live and local database URLs are the same");

const stopDb = (await localDbRunning()) ? null : await startLocalDb();

// Parents before children, for the foreign keys.
const TABLES = ["operators", "keystones", "members", "item_batches", "chip_counters"] as const;
const SERIALS: [string, string][] = [["operators", "seq"], ["keystones", "seq"], ["members", "seq"], ["item_batches", "seq"]];

const source = new pg.Client({ connectionString: live });
const target = new pg.Client({ connectionString: local });
try {
  // Same schema as the live database: apply the migrations locally first.
  process.env.DATABASE_URL = local;
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { getDb, closeDb } = await import("../lib/db/client");
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
  await closeDb();

  await source.connect();
  await target.connect();
  const rows: Record<string, unknown[]> = {};
  for (const t of TABLES) rows[t] = (await source.query(`select coalesce(json_agg(x), '[]') as rows from ${t} x`)).rows[0].rows;

  await target.query("begin");
  await target.query(`truncate ${[...TABLES, "claim_locks"].join(", ")} cascade`);
  for (const t of TABLES) {
    await target.query(`insert into ${t} select * from json_populate_recordset(null::${t}, $1::json)`, [JSON.stringify(rows[t])]);
  }
  for (const [t, col] of SERIALS) {
    await target.query(`select setval(pg_get_serial_sequence('${t}', '${col}'), coalesce((select max(${col}) from ${t}), 0) + 1, false)`);
  }
  await target.query("commit");
  console.log("Copied the live data into the local database:");
  for (const t of TABLES) console.log(`  ${t.padEnd(14)} ${rows[t].length}`);
} catch (err) {
  await target.query("rollback").catch(() => {});
  throw err;
} finally {
  await source.end().catch(() => {});
  await target.end().catch(() => {});
  await stopDb?.();
}
