import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, dirname, extname, join } from "node:path";
import { parseAsset } from "./asset.ts";
import { checkStorage, duBytes, holdsRecords, isoToday, type StorageOptions } from "./check.ts";
import { cacheDir, fetchCache, type FetchCache } from "./fetch-cache.ts";
import { newestWrite } from "./measure.ts";
import { openPathsOf } from "./open-files.ts";
import { saveCommands, saveFolder, type SaveCommands } from "./save.ts";

const WEIGHT_EXTENSIONS = new Set([
  ".safetensors",
  ".pt",
  ".ckpt",
  ".bin",
  ".gguf",
  ".onnx",
  ".npz",
  ".parquet",
  ".joblib",
  ".pkl",
]);

export interface ExpireOptions extends StorageOptions {
  /** Actually delete expired scratch folders; false (default) is a dry run. */
  readonly apply?: boolean;
  /** Allow deleting expired scratch folders that contain model weights files. */
  readonly includeWeights?: boolean;
  /** An rclone path: each folder is saved there and checked before it is deleted. */
  readonly saveTo?: string;
  /** The commands a save runs; injectable for tests. */
  readonly commands?: SaveCommands;
  /** The tracked code file that names a folder, if any; injectable for tests. */
  readonly readerOf?: (repo: string, name: string) => string | undefined;
  /** The repo's fetch cache, `null` for none; by default what `storage/homes.json` declares. */
  readonly fetch?: FetchCache | null;
  /** The open paths, `lsof -Fn` text, empty when they cannot be listed; injectable for tests. */
  readonly openPaths?: () => string;
  /** When anything in a folder was last written, in ms; injectable for tests. */
  readonly lastWrite?: (abs: string) => number;
}

export interface ExpiredItem {
  readonly path: string;
  readonly bytes: number;
  readonly until?: string;
  readonly deleted: boolean;
  /** Where its archive is, when it was saved first. */
  readonly savedTo?: string;
}

export interface SkippedExpiredItem {
  readonly path: string;
  readonly reason: string;
  /** Its size, when it is over its lease only because of its reader. */
  readonly bytes?: number;
  /** The code file that names it, in a repo with no fetch cache to bring it back. */
  readonly reader?: string;
  /** A save or delete that went wrong, unlike a folder policy keeps. */
  readonly failed?: boolean;
}

export interface ExpireReport {
  readonly applied: boolean;
  readonly removed: ExpiredItem[];
  readonly skipped: SkippedExpiredItem[];
  readonly bytesFreed: number;
}

function containsWeights(dir: string): boolean {
  const walk = (cur: string): boolean => {
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      const full = join(cur, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (walk(full)) return true;
      } else if (WEIGHT_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        return true;
      }
    }
    return false;
  };
  return walk(dir);
}

/** Why a folder's own ended lease does not decide for what is inside it, if it does not. */
function heldInside(dir: string, today: string): string | undefined {
  if (holdsRecords(dir)) return "a container: the folders in it expire by their own leases";
  const walk = (cur: string): string | undefined => {
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = join(cur, entry.name);
      const file = join(full, "asset.json");
      if (existsSync(file)) {
        const asset = parseAsset(full, readFileSync(file, "utf8"));
        const until = typeof asset === "string" ? undefined : asset.lease?.until;
        const ended = typeof asset !== "string" && asset.designation === "scratch";
        if (!ended || !until || until >= today)
          return `holds ${entry.name}, whose lease has not ended`;
      }
      const inside = walk(full);
      if (inside) return inside;
    }
    return undefined;
  };
  return walk(dir);
}

/** With `saveTo`, a folder written this recently is in use, whatever its lease says. */
const IN_USE_MS = 2 * 24 * 60 * 60 * 1000;

export { newestWrite };

/** Tests and prose name folders without reading them. */
const NOT_READERS = [
  "**/*.lock.json",
  ".devnotes/**",
  "docs/**",
  "**/docs/**",
  "storage/**",
  "**/tests/**",
  "**/test/**",
  "**/test_*.py",
  "**/conftest.py",
  "**/*_test.py",
  "**/*.test.ts",
].map((glob) => `:(exclude,glob)${glob}`);

/** The first tracked code or job file that names the folder: something may still read it here. */
export function trackedReader(repo: string, name: string): string | undefined {
  try {
    const out = execFileSync(
      "git",
      ["grep", "-lFw", "-e", name, "--", "*.py", "*.ts", "*.sh", "*.json", ...NOT_READERS],
      { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    return out.split("\n")[0] || undefined;
  } catch (error) {
    if ((error as { status?: number }).status === 1) return undefined; // git grep: no match
    throw error;
  }
}

/** Remove expired `scratch` assets (dry run by default), skipping symlinks, sole copies,
 * folders a model registry references (all, while a registry cannot be read), and weights unless
 * `includeWeights` is set. With `saveTo`, each folder is first saved to Drive and checked
 * (`saveFolder`): weights go too; a folder written in the last two days or with a file open stays,
 * and one that could not be saved is kept and reported as failed. A folder that tracked code names
 * is filed at its own path instead, where the repo's fetch cache brings it back from; without one
 * it stays, with its size and the reader. The fetch cache's own folder is left to `evict`. */
export function expireStorage(repo: string, options: ExpireOptions = {}): ExpireReport {
  const apply = options.apply ?? false;
  const includeWeights = options.includeWeights ?? false;
  const sizeOf = options.sizeOf ?? duBytes;
  const { saveTo } = options;
  const commands = options.commands ?? saveCommands;
  const readerOf = options.readerOf ?? trackedReader;
  const lastWrite = options.lastWrite ?? newestWrite;
  const fetch = options.fetch === undefined ? fetchCache(repo) : (options.fetch ?? undefined);
  const cache = fetch?.dir ?? cacheDir(repo);
  let opened: string | undefined;
  const openPaths = (): string => (opened ??= (options.openPaths ?? openPathsOf)());
  const today = options.today ?? isoToday();
  // Saving to Drive frees the internal disk: `.local` only, not a walk of the archive drive.
  const roots = options.roots ?? (saveTo ? [".local"] : undefined);
  // The sizes checked here are budgets, which expiry does not use.
  const report = checkStorage(repo, { ...options, roots, sizeOf: () => 0 });
  const expiredPaths = new Set(
    report.findings.filter((f) => f.rule === "storage-lease-expired").map((f) => f.path),
  );
  const repoReal = realpathSync(repo);
  const { references } = report;
  const unread = references.problems.map((p) => p.path).join(", ");
  const removed: ExpiredItem[] = [];
  const skipped: SkippedExpiredItem[] = [];
  let bytesFreed = 0;
  const remove = (item: Omit<ExpiredItem, "deleted">, real: string): void => {
    if (apply) rmSync(real, { recursive: true, force: true });
    removed.push({ ...item, deleted: apply });
    bytesFreed += item.bytes;
  };
  /** Filed together at the end: one folder takes half a minute, nearly all of it waiting. */
  const toFile: { item: Omit<ExpiredItem, "deleted">; real: string }[] = [];

  for (const asset of report.assets) {
    if (!expiredPaths.has(asset.path)) continue;
    if (cache && (asset.path === cache || asset.path.startsWith(`${cache}/`))) continue;
    if (toFile.some(({ item }) => asset.path.startsWith(`${item.path}/`))) continue;
    if (asset.designation !== "scratch" || asset.record === "this") {
      skipped.push({
        path: asset.path,
        reason: `not deletable scratch (${asset.designation}${asset.record === "this" ? ", record=this" : ""})`,
      });
      continue;
    }
    const abs = join(repo, asset.path);
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      continue;
    }
    if (st.isSymbolicLink()) {
      skipped.push({ path: asset.path, reason: "refused: symlink" });
      continue;
    }
    const by = references.by(abs);
    if (by) {
      skipped.push({ path: asset.path, reason: `refused: referenced by ${by} (model registry)` });
      continue;
    }
    if (unread) {
      skipped.push({ path: asset.path, reason: `refused: cannot read the registry ${unread}` });
      continue;
    }
    const real = realpathSync(abs);
    if (!real.startsWith(`${repoReal}/`)) {
      skipped.push({ path: asset.path, reason: "refused: resolves outside repo" });
      continue;
    }
    const held = st.isDirectory() ? heldInside(real, today) : undefined;
    if (held) {
      skipped.push({ path: asset.path, reason: held });
      continue;
    }
    if (!includeWeights && !saveTo && st.isDirectory() && containsWeights(real)) {
      skipped.push({
        path: asset.path,
        reason: "holds model weights (pass --include-weights to remove)",
      });
      continue;
    }
    if (saveTo && Date.now() - lastWrite(real) < IN_USE_MS) {
      skipped.push({ path: asset.path, reason: "written in the last two days" });
      continue;
    }
    if (saveTo) {
      const list = openPaths();
      const open = !list
        ? "cannot list open files"
        : list.includes(`${real}/`) || list.includes(`${real}\n`)
          ? "a file in it is open"
          : undefined;
      if (open) {
        skipped.push({ path: asset.path, reason: open });
        continue;
      }
    }
    const reader = saveTo ? readerOf(repo, basename(asset.path)) : undefined;
    const bytes = sizeOf(real);
    if (reader && !fetch) {
      const reason = `over its lease, kept: named by ${reader}, and no fetch cache can bring it back`;
      skipped.push({ path: asset.path, reason, bytes, reader });
      continue;
    }
    const item = { path: asset.path, bytes, until: asset.lease?.until };
    if (apply && reader) {
      toFile.push({ item, real });
      continue;
    }
    let savedTo: string | undefined;
    if (apply && saveTo) {
      const parent = dirname(asset.path).replace(/^\.local\/?/u, "");
      try {
        savedTo = saveFolder(real, [saveTo, today, parent].filter(Boolean).join("/"), commands);
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        skipped.push({ path: asset.path, reason: `kept, not saved: ${why}`, failed: true });
        continue;
      }
    }
    remove({ ...item, savedTo }, real);
  }

  if (fetch && toFile.length > 0) {
    const started = Date.now();
    const filed = fetch.file(toFile.map(({ item }) => item.path));
    for (const { item, real } of toFile) {
      const done = filed.get(item.path) ?? { failed: "not filed" };
      if ("failed" in done) {
        const reason = `kept, not saved: ${done.failed}`;
        skipped.push({ path: item.path, reason, failed: true });
      } else if (lastWrite(real) >= started) {
        skipped.push({ path: item.path, reason: "written while it was being saved" });
      } else {
        remove({ ...item, savedTo: done.at }, real);
      }
    }
  }

  return { applied: apply, removed, skipped, bytesFreed };
}
