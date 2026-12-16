import { existsSync } from "node:fs";
import { join } from "node:path";
import { expireStorage, type ExpireOptions } from "@heygrady/repo-doctor";

export const DEFAULT_SCRATCH_NUDGE_BYTES = 2 ** 30; // 1 GiB

/**
 * Friendly, non-blocking finish nudge: when expired local `scratch` reaches `thresholdBytes`
 * (default 1 GiB), return one actionable line pointing to `yarn repo-doctor storage --expire --apply`.
 * Never throws or blocks a finish ceremony.
 */
export function expiredScratchNudge(
  root: string,
  options: ExpireOptions & { readonly thresholdBytes?: number } = {},
): string | null {
  if (!existsSync(join(root, ".local"))) return null;
  const threshold = options.thresholdBytes ?? DEFAULT_SCRATCH_NUDGE_BYTES;
  try {
    const report = expireStorage(root, { ...options, roots: [".local"], apply: false });
    if (report.removed.length === 0 || report.bytesFreed < threshold) return null;
    const gib = (report.bytesFreed / 2 ** 30).toFixed(1);
    return (
      `nudge: ${report.removed.length} expired scratch folder(s) (${gib} GiB) — ` +
      "run `yarn repo-doctor storage --expire --apply` to reclaim"
    );
  } catch {
    return null;
  }
}
