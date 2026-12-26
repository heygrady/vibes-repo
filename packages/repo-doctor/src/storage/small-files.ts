import { existsSync, lstatSync, opendirSync } from "node:fs";
import { extname, join } from "node:path";
import type { Finding } from "../finding.ts";
import type { StorageReport } from "./check.ts";

export const DEFAULT_SMALL_FILES_THRESHOLD = 500;
/** A file under this counts as small, whatever its type: the cost is their number. */
export const SMALL_FILE_BYTES: number = 1024 * 1024;
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const SKIP_DIRS = new Set([
  "node_modules",
  ".venv",
  ".git",
  ".vibes-cache",
  "__pycache__",
  "site-packages",
  "huggingface",
  "uv",
]);

export interface SmallFilesOptions {
  /** Small files in one asset before warning (default 500). */
  readonly threshold?: number;
  /** Max directory depth to inspect per asset (default 8). */
  readonly maxDepth?: number;
  /** Folders opened per asset at most (default 2,000), so a wide tree stays quick. */
  readonly maxDirs?: number;
  /** Time for the archive's assets together (default 20 s): it may be a slow drive or a share. */
  readonly archiveMs?: number;
  /** Told what the time limit left out, so a short look never reads as a clean one. */
  readonly note?: (line: string) => void;
}

function countSmallFiles(
  root: string,
  limits: { files: number; depth: number; dirs: number; until: number },
): { total: number; images: number; cut: boolean } {
  let total = 0;
  let images = 0;
  let dirs = 0;
  let cut = false;
  const queue: { dir: string; depth: number }[] = [{ dir: root, depth: 0 }];
  for (let next = queue.pop(); next && total <= limits.files; next = queue.pop()) {
    const { dir, depth } = next;
    if (Date.now() > limits.until) {
      cut = true;
      break;
    }
    // A checkout of a repo is source, not data.
    if ((dirs += 1) > limits.dirs || existsSync(join(dir, ".git"))) continue;
    let handle;
    try {
      handle = opendirSync(dir); // read entry by entry: one folder may hold a million files
    } catch {
      continue;
    }
    try {
      for (let e = handle.readSync(); e && total <= limits.files; e = handle.readSync()) {
        if (e.isDirectory()) {
          if (depth < limits.depth && !SKIP_DIRS.has(e.name))
            queue.push({ dir: join(dir, e.name), depth: depth + 1 });
        } else if (e.isFile()) {
          let size;
          try {
            size = lstatSync(join(dir, e.name)).size;
          } catch {
            continue;
          }
          if (size >= SMALL_FILE_BYTES) continue;
          total += 1;
          if (IMAGE_EXTS.has(extname(e.name).toLowerCase())) images += 1;
        }
      }
    } finally {
      handle.closeSync();
    }
  }
  return { total, images, cut };
}

/** Fast, bounded check for trees of small files under `.local/` and `.archive/` (warns, never blocks). */
export function smallFilesFindings(
  repo: string,
  report: StorageReport,
  options: SmallFilesOptions = {},
): Finding[] {
  const threshold = options.threshold ?? DEFAULT_SMALL_FILES_THRESHOLD;
  const findings: Finding[] = [];
  const seen = new Set<string>();
  let archiveLeft = options.archiveMs ?? 20_000;
  let unseen = 0;

  for (const asset of report.assets) {
    if (seen.has(asset.path)) continue;
    if (asset.path.includes("/cache/uv") || asset.path.includes("/cache/huggingface")) continue;
    seen.add(asset.path);
    // One line for a tree: the folder already named holds these files too.
    if (findings.some((f) => asset.path.startsWith(`${f.path}/`))) continue;
    const archived = asset.path.startsWith(".archive/");
    if (archived && archiveLeft <= 0) {
      unseen += 1;
      continue;
    }
    const abs = join(repo, asset.path);
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      continue;
    }
    if (!st.isDirectory() || st.isSymbolicLink()) continue;
    const start = Date.now();
    const { total, images, cut } = countSmallFiles(abs, {
      files: threshold,
      depth: options.maxDepth ?? 8,
      dirs: options.maxDirs ?? 2000,
      until: archived ? start + archiveLeft : Number.POSITIVE_INFINITY,
    });
    if (archived) archiveLeft -= Date.now() - start;
    if (total > threshold) {
      const pictures = images * 2 >= total;
      const hint = pictures
        ? "pack into WebDataset .tar shards + index.parquet (`vibes_store.image_shards`)"
        : "pack into zstd Parquet, a row per file (a finished label round: `rig_core.compact.compact_round`; " +
          "raw responses and the rest: vibes-store skill, file-layout.md)";
      findings.push({
        rule: "storage-small-files",
        severity: "warning",
        path: asset.path,
        message: `more than ${threshold} ${pictures ? "image" : "small"} files (under 1 MiB) — ${hint}`,
        fixable: false,
      });
    } else if (cut) unseen += 1;
  }
  if (unseen > 0)
    options.note?.(`small files: out of time in .archive; ${unseen} folder(s) not looked at`);
  return findings;
}
