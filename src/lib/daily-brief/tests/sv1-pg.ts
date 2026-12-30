/**
 * SV1 — un PostgreSQL adevărat, local și temporar, pentru testele cu două sesiuni (rând blocat, salvare în timpul
 * verificării). PGlite are o singură sesiune, deci nu poate arăta o blocare. Clusterul trăiește în /tmp și dispare la
 * final; nu atinge nicio bază de date reală. Fără o instalare PostgreSQL găsită, testele se sar (`sv1PgBin()` = null).
 */
import { spawnSync } from "node:child_process";
import { chownSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";

export function sv1PgBin(): string | null {
  const fromEnv = process.env["SV1_PG_BIN"];
  if (fromEnv && existsSync(join(fromEnv, "initdb"))) return fromEnv;
  try {
    for (const name of readdirSync("/nix/store")) {
      if (!/-postgresql-\d+(\.\d+)*$/.test(name)) continue;
      const bin = join("/nix/store", name, "bin");
      if (existsSync(join(bin, "initdb")) && existsSync(join(bin, "pg_ctl"))) return bin;
    }
  } catch { /* fără /nix/store */ }
  return null;
}

export type Sv1Pg = { session: (max?: number) => postgres.Sql; stop: () => Promise<void> };

/** Pornește clusterul; PostgreSQL refuză să ruleze ca root, deci acolo rulează ca utilizatorul fără drepturi. */
export function startSv1Pg(bin: string): Sv1Pg {
  const dir = mkdtempSync(join(tmpdir(), "sv1pg-"));
  const root = process.getuid?.() === 0;
  if (root) chownSync(dir, 65534, 65534);
  const as = root ? { uid: 65534, gid: 65534 } : {};
  const port = 55000 + Math.floor(Math.random() * 4000);
  const data = join(dir, "data");
  const run = (cmd: string, args: string[]) => {
    const out = spawnSync(join(bin, cmd), args, { ...as, encoding: "utf8", env: { PATH: process.env["PATH"] ?? "", LC_ALL: "C" } });
    if (out.status !== 0) throw new Error(`${cmd}: ${out.stderr || out.stdout}`);
  };
  run("initdb", ["-D", data, "-U", "postgres", "-A", "trust", "--no-sync", "-E", "UTF8"]);
  run("pg_ctl", ["-D", data, "-o", `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off -c unix_socket_directories=`, "-l", join(dir, "log"), "-w", "start"]);
  const sessions: postgres.Sql[] = [];
  return {
    session: (max = 1) => {
      const sql = postgres({ host: "127.0.0.1", port, user: "postgres", password: "", database: "postgres", ssl: false, max, onnotice: () => undefined });
      sessions.push(sql);
      return sql;
    },
    stop: async () => {
      await Promise.all(sessions.map((sql) => sql.end({ timeout: 2 }).catch(() => undefined)));
      try { run("pg_ctl", ["-D", data, "-m", "immediate", "stop"]); } finally { rmSync(dir, { recursive: true, force: true }); }
    },
  };
}
