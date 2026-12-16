import { lstatSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import type { Finding } from "../finding.ts";
import type { StorageReport } from "./check.ts";

export const DEFAULT_SMALL_FILES_THRESHOLD = 500;
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const TEXT_EXTS = new Set([".json", ".jsonl", ".txt", ".log"]);
const SKIP_DIRS = new Set(["node_modules", ".venv", ".git", "huggingface", "uv"]);

export interface SmallFilesOptions {
  /** Loose-file threshold before warning (default 500). */
  readonly threshold?: number;
  /** Max directory depth to inspect per asset (default 3). */
  readonly maxDepth?: number;
}

function countLooseFiles(
  dir: string,
  limit: number,
  maxDepth: number,
): { total: number; images: number } {
  let total = 0;
  let images = 0;
  const walk = (cur: string, depth: number): void => {
    if (total > limit || depth > maxDepth) return;
    let entries;
    try {
      entries = readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (total > limit) return;
      if (entry.isSymbolicLink() || SKIP_DIRS.has(entry.name)) continue;
      if (entry.isDirectory()) {
        walk(join(cur, entry.name), depth + 1);
      } else if (entry.isFile()) {
        const ext = extname(entry.name).toLowerCase();
        if (IMAGE_EXTS.has(ext)) {
          total += 1;
          images += 1;
        } else if (TEXT_EXTS.has(ext)) {
          total += 1;
        }
      }
    }
  };
  walk(dir, 0);
  return { total, images };
}

/** Fast, bounded check for loose small-file trees under `.local/` assets (warns, never blocks). */
export function smallFilesFindings(
  repo: string,
  report: StorageReport,
  options: SmallFilesOptions = {},
): Finding[] {
  const threshold = options.threshold ?? DEFAULT_SMALL_FILES_THRESHOLD;
  const maxDepth = options.maxDepth ?? 3;
  const findings: Finding[] = [];
  const seen = new Set<string>();

  for (const asset of report.assets) {
    if (!asset.path.startsWith(".local/") || seen.has(asset.path)) continue;
    if (asset.path.includes("/cache/uv") || asset.path.includes("/cache/huggingface")) continue;
    seen.add(asset.path);
    const abs = join(repo, asset.path);
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      continue;
    }
    if (!st.isDirectory() || st.isSymbolicLink()) continue;
    const { total, images } = countLooseFiles(abs, threshold, maxDepth);
    if (total > threshold) {
      const hint =
        images * 2 >= total
          ? "pack into WebDataset .tar shards + index.parquet (`vibes_store.image_shards`)"
          : "pack into zstd Parquet or SQLite WAL (`rig_core.compact.compact_round`)";
      findings.push({
        rule: "storage-small-files",
        severity: "warning",
        path: asset.path,
        message: `more than ${threshold} loose ${images * 2 >= total ? "image" : "text/JSON"} files — ${hint}`,
        fixable: false,
      });
    }
  }
  return findings;
}
