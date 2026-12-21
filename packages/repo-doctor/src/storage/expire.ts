import { lstatSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { extname, join } from "node:path";
import { checkStorage, duBytes, type StorageOptions } from "./check.ts";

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
}

export interface ExpiredItem {
  readonly path: string;
  readonly bytes: number;
  readonly until?: string;
  readonly deleted: boolean;
}

export interface SkippedExpiredItem {
  readonly path: string;
  readonly reason: string;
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

/** Remove expired `scratch` assets (dry run by default), skipping symlinks, sole copies,
 * folders a model registry references (all, while a registry cannot be read), and weights unless
 * `includeWeights` is set. */
export function expireStorage(repo: string, options: ExpireOptions = {}): ExpireReport {
  const apply = options.apply ?? false;
  const includeWeights = options.includeWeights ?? false;
  const sizeOf = options.sizeOf ?? duBytes;
  const report = checkStorage(repo, options);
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
    if (!includeWeights && st.isDirectory() && containsWeights(real)) {
      skipped.push({
        path: asset.path,
        reason: "holds model weights (pass --include-weights to remove)",
      });
      continue;
    }
    const bytes = sizeOf(real);
    if (apply) {
      rmSync(real, { recursive: true, force: true });
    }
    removed.push({ path: asset.path, bytes, until: asset.lease?.until, deleted: apply });
    bytesFreed += bytes;
  }

  return { applied: apply, removed, skipped, bytesFreed };
}
