import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

/** Whoever checks a path before a guarded call runs (the setup file's current guard). */
export type Check = (path: unknown, how: string) => void;

// Each guarded function and which of its arguments are paths. Reads, stats and listings are the
// point; opens, writes and moves come along, as Python's `open` guards writes too.
const ONE = [
  "access",
  "appendFile",
  "createReadStream",
  "createWriteStream",
  "exists",
  "lstat",
  "mkdir",
  "open",
  "opendir",
  "readFile",
  "readdir",
  "readlink",
  "realpath",
  "rm",
  "rmdir",
  "stat",
  "statfs",
  "unlink",
  "watch",
  "writeFile",
] as const;
const TWO = ["copyFile", "cp", "rename", "symlink", "link"] as const;

const SYNC = (name: string) =>
  name.startsWith("create") || name === "watch" ? [] : [`${name}Sync`];

const INSTALLED = Symbol.for("@heygrady/test-live-data-vitest/installed");

/**
 * Wrap `node:fs`, `node:fs/promises` and `node:sqlite`'s `DatabaseSync` so every call checks its
 * path arguments first, then `syncBuiltinESMExports` so named ES imports (`import { readFileSync }
 * from "node:fs"`) see the wrappers too, whenever they were imported. Once per worker: a second
 * call (another test file in a non-isolated worker) only swaps the check.
 */
export function install(check: Check): void {
  const state = globalThis as { [INSTALLED]?: { check: Check } };
  if (state[INSTALLED]) {
    state[INSTALLED].check = check;
    return;
  }
  const holder = { check };
  state[INSTALLED] = holder;
  const run: Check = (path, how) => holder.check(path, how);
  const sync = fs as unknown as Record<string, unknown>;
  const promises = fs.promises as unknown as Record<string, unknown>;
  for (const name of ONE) {
    for (const n of [name, ...SYNC(name)]) wrap(sync, n, `fs.${n}`, 1, run);
    wrap(promises, name, `fs/promises.${name}`, 1, run);
  }
  for (const name of TWO) {
    for (const n of [name, `${name}Sync`]) wrap(sync, n, `fs.${n}`, 2, run);
    wrap(promises, name, `fs/promises.${name}`, 2, run);
  }
  wrapSqlite(run);
  syncBuiltinESMExports();
}

function wrap(
  target: Record<string, unknown>,
  name: string,
  how: string,
  paths: number,
  check: Check,
) {
  const original = target[name];
  if (typeof original !== "function") return;
  const guarded = function (this: unknown, ...args: unknown[]) {
    for (let i = 0; i < paths; i++) check(args[i], how);
    return (original as (...a: unknown[]) => unknown).apply(this, args);
  };
  // Keep what hangs off the original: `realpathSync.native`, `exists`'s promisify.custom.
  for (const key of Reflect.ownKeys(original)) {
    if (key === "length" || key === "name" || key === "prototype") continue;
    Object.defineProperty(guarded, key, Object.getOwnPropertyDescriptor(original, key)!);
  }
  Object.defineProperty(guarded, "name", { value: name });
  target[name] = guarded;
}

function wrapSqlite(check: Check): void {
  let sqlite: Record<string, unknown>;
  try {
    sqlite = process.getBuiltinModule("node:sqlite") as unknown as Record<string, unknown>;
  } catch {
    return; // a Node without node:sqlite has nothing to guard
  }
  const Original = sqlite.DatabaseSync as (new (...args: unknown[]) => object) | undefined;
  if (typeof Original !== "function") return;
  class DatabaseSync extends Original {
    constructor(...args: unknown[]) {
      check(args[0], "sqlite.DatabaseSync");
      super(...args);
    }
  }
  for (const name of ["DatabaseSync", "Database"])
    if (sqlite[name] === Original) sqlite[name] = DatabaseSync;
}
