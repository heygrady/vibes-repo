/**
 * Codex's old threads, through its own `codex delete`, a capped batch at a time. Codex has no age
 * setting. Its databases are only ever read here (`sqlite3`, read-only) to learn which threads are
 * old; the delete is Codex's, which clears the rollout and the rows in both databases. The files do
 * not shrink: freed pages are reused.
 *
 * A delete also takes the threads a thread spawned, without listing them, so a thread stays while
 * anything below it is recent, pinned or named.
 */
import { join } from "node:path";
import type { PruneResult } from "./agy.ts";
import { cutoffOf, type Machine } from "./system.ts";

const UUID = /^[0-9a-f-]{36}$/;
/** Threads one run deletes at most. */
export const CODEX_MAX = 500;
/** Deletes refused in a row before a run gives up: Codex is broken, not one thread. */
const GIVE_UP = 10;

export const codexHome = (m: Machine): string => join(m.home, ".codex");

/** The newest `<name>_<n>.sqlite` in Codex's home (it numbers them by schema). */
export function database(m: Machine, name: string): string | undefined {
  const numbered = m
    .list(codexHome(m))
    .flatMap(({ name: file }) => {
      const n = new RegExp(`^${name}_(\\d+)\\.sqlite$`).exec(file)?.[1];
      return n ? [{ file, n: Number(n) }] : [];
    })
    .sort((a, b) => b.n - a.n);
  return numbered[0] && join(codexHome(m), numbered[0].file);
}

/** Rows of a read-only query; undefined when the database cannot be read or has another shape. */
export function query(m: Machine, db: string, sql: string): string[][] | undefined {
  // with no `-wal` beside it nobody has the database open, and read-only mode cannot make one
  const mode = m.exists(`${db}-wal`) ? "mode=ro" : "immutable=1";
  const got = m.run("sqlite3", ["-batch", `file:${db}?${mode}`, sql]);
  if (got.status !== 0) return undefined;
  return got.out
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("|"));
}

export interface OldThreads {
  /** Every thread older than the days we keep. */
  readonly old: number;
  /** Which of them may go, oldest first, at most the limit asked for. */
  readonly ids: string[];
}

/** Every thread with something below it that must stay. EDGES: parent, child, is the child kept. */
export function holders(edges: readonly (readonly [string, string, boolean])[]): Set<string> {
  const held = new Set<string>();
  const up = (child: string): void => {
    for (const [parent, c] of edges)
      if (c === child && !held.has(parent)) {
        held.add(parent);
        up(parent);
      }
  };
  for (const [, child, kept] of edges) if (kept) up(child);
  return held;
}

/** SQL: thread `t` is old, and nobody pinned or named it. */
const goesSql = (before: number): string =>
  `t.updated_at < ${before} and t.is_pinned = 0 and t.name is null`;
const secondsBefore = (m: Machine): number => Math.floor(cutoffOf(m) / 1000);

export function oldThreads(m: Machine, limit: number): OldThreads | undefined {
  const db = database(m, "state");
  if (!db) return undefined;
  const before = secondsBefore(m);
  const goes = goesSql(before);
  const count = query(m, db, `select count(*) from threads where updated_at < ${before}`);
  const below = query(
    m,
    db,
    `select e.p, e.c, ifnull(not (${goes}), 0) from (select parent_thread_id p, child_thread_id c` +
      ` from thread_spawn_edges union select attached_thread_parent_id, id from threads` +
      ` where attached_thread_parent_id is not null) e left join threads t on t.id = e.c`,
  );
  if (!count || !below) return undefined;
  const held = holders(below.map(([p, c, kept]) => [p!, c!, kept === "1"] as const));
  const rows = query(
    m,
    db,
    `select t.id from threads t where ${goes} order by t.updated_at limit ${limit + held.size}`,
  );
  if (!rows) return undefined;
  const open = limit > 0 ? openThreads(m) : "";
  if (open === undefined) return undefined;
  const ids = rows.map(([id]) => id!).filter((id) => !held.has(id) && !open.includes(id));
  return { old: Number(count[0]?.[0] ?? 0), ids: ids.slice(0, limit) };
}

/** The rollouts some process has open now, as one text to look an id up in. */
function openThreads(m: Machine): string | undefined {
  const got = m.run("lsof", ["-w", "-n", "-P", "-u", String(m.uid), "-Fn"]);
  if (got.out === "") return undefined; // something is always open: this is a failed read
  return got.out
    .split("\n")
    .filter((line) => line.includes("/rollout-"))
    .join("\n");
}

/** The Codex the desktop app keeps up to date, else the one on PATH. */
function binary(m: Machine): string {
  const daemon = join(codexHome(m), "packages/app-server-daemon/current/bin/codex");
  return m.exists(daemon) ? daemon : "codex";
}

export function pruneCodex(m: Machine, apply: boolean, max = CODEX_MAX): PruneResult {
  const db = database(m, "state");
  if (!db) return { lines: ["codex: skipped, no history here"], failed: false };
  const codex = binary(m);
  if (m.run(codex, ["--version"]).status !== 0)
    return { lines: ["codex: skipped, not installed"], failed: false };
  // room for the ones Codex refuses (a thread with forks), which come first again every day
  const found = oldThreads(m, max * 2);
  if (!found)
    return {
      lines: ["codex: cannot tell which threads are old and closed; nothing deleted"],
      failed: true,
    };
  if (!apply) {
    const now = Math.min(max, found.ids.length);
    const lines = [`codex: would delete ${now} of ${found.old} threads older than 7 days`];
    return { lines, failed: false };
  }
  let [gone, refused, inARow] = [0, 0, 0];
  let why = "";
  for (const id of found.ids) {
    if (gone >= max || inARow >= GIVE_UP) break;
    // asked again just before: it may have been resumed, or gone with the thread that spawned it
    const still = `select 1 from threads t where t.id = '${id}' and ${goesSql(secondsBefore(m))}`;
    if (!UUID.test(id) || !query(m, db, still)?.length) continue;
    const got = m.run(codex, ["delete", "--force", id]);
    if (got.status === 0) {
      gone += 1;
      inARow = 0;
    } else {
      refused += 1;
      inARow += 1;
      why = (got.err || got.out).trim().split("\n").at(-1) ?? "";
    }
  }
  const lines = [`codex: deleted ${gone} of ${found.old} threads older than 7 days`];
  if (refused > 0) lines.push(`codex: ${refused} not deleted; the last said: ${why}`);
  return { lines, failed: inARow >= GIVE_UP };
}
