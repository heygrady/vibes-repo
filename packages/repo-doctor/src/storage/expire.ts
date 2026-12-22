import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, dirname, extname, join } from "node:path";
import { parseAsset } from "./asset.ts";
import { checkStorage, duBytes, holdsRecords, isoToday, type StorageOptions } from "./check.ts";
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

/** The newest write anywhere in a folder (or the file itself), in ms. */
export function newestWrite(abs: string): number {
  const st = lstatSync(abs);
  if (!st.isDirectory()) return st.mtimeMs;
  return readdirSync(abs).reduce((t, name) => Math.max(t, newestWrite(join(abs, name))), 0);
}

/** The first tracked code or job file that names the folder: something may still read it here. */
export function trackedReader(repo: string, name: string): string | undefined {
  try {
    const out = execFileSync(
      "git",
      [
        "grep",
        "-lFw",
        "-e",
        name,
        "--",
        "*.py",
        "*.ts",
        "*.sh",
        "*.json",
        ":!*.lock.json",
        ":!.devnotes",
      ],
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
 * (`saveFolder`): weights go too, a folder that tracked code still names or that was written in
 * the last two days stays, and one that could not be saved is kept and reported as failed. */
export function expireStorage(repo: string, options: ExpireOptions = {}): ExpireReport {
  const apply = options.apply ?? false;
  const includeWeights = options.includeWeights ?? false;
  const sizeOf = options.sizeOf ?? duBytes;
  const { saveTo } = options;
  const commands = options.commands ?? saveCommands;
  const readerOf = options.readerOf ?? trackedReader;
  const lastWrite = options.lastWrite ?? newestWrite;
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

  for (const asset of report.assets) {
    if (!expiredPaths.has(asset.path)) continue;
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
    const reader = saveTo ? readerOf(repo, basename(asset.path)) : undefined;
    if (reader) {
      skipped.push({ path: asset.path, reason: `still named by ${reader}` });
      continue;
    }
    if (saveTo && Date.now() - lastWrite(real) < IN_USE_MS) {
      skipped.push({ path: asset.path, reason: "written in the last two days" });
      continue;
    }
    const bytes = sizeOf(real);
    let savedTo: string | undefined;
    if (apply) {
      if (saveTo) {
        const parent = dirname(asset.path).replace(/^\.local\/?/u, "");
        try {
          savedTo = saveFolder(real, [saveTo, today, parent].filter(Boolean).join("/"), commands);
        } catch (error) {
          const why = error instanceof Error ? error.message : String(error);
          skipped.push({ path: asset.path, reason: `kept, not saved: ${why}`, failed: true });
          continue;
        }
      }
      rmSync(real, { recursive: true, force: true });
    }
    removed.push({ path: asset.path, bytes, until: asset.lease?.until, deleted: apply, savedTo });
    bytesFreed += bytes;
  }

  return { applied: apply, removed, skipped, bytesFreed };
}
