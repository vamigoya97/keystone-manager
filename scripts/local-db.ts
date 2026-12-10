/**
 * The local Postgres 17 (embedded-postgres, no install) that localhost uses.
 * Data lives in data/postgres (ignored by git). Shared by `npm run db:local`
 * and `npm run dev`.
 */
import { existsSync } from "fs";
import net from "net";
import path from "path";
import EmbeddedPostgres from "embedded-postgres";

export const LOCAL_PORT = 5433;
export const LOCAL_DATABASE_URL = `postgres://keystone:keystone@localhost:${LOCAL_PORT}/keystone`;

/** Is something already listening on the local Postgres port (say, `npm run db:local` in another tab)? */
export function localDbRunning(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(LOCAL_PORT, "127.0.0.1");
    socket.once("connect", () => (socket.end(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

/** Start the local Postgres (creating it on first run) with the keystone and keystone_test databases. Returns a stop function. */
export async function startLocalDb(): Promise<() => Promise<void>> {
  const dir = path.join(process.cwd(), "data", "postgres");
  const fresh = !existsSync(path.join(dir, "PG_VERSION"));
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: "keystone",
    password: "keystone",
    port: LOCAL_PORT,
    persistent: true,
    // Local only: never listen beyond this machine.
    postgresFlags: ["-c", "listen_addresses=localhost"],
    onLog: () => {},
  });
  if (fresh) await pg.initialise();
  await pg.start();
  // Create only what's missing: the library's create call leaves its connection open when it fails.
  const client = pg.getPgClient();
  await client.connect();
  const have = new Set((await client.query("select datname from pg_database")).rows.map((r: { datname: string }) => r.datname));
  await client.end();
  for (const name of ["keystone", "keystone_test"]) if (!have.has(name)) await pg.createDatabase(name);
  return () => pg.stop();
}
