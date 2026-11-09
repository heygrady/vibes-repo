import { basename } from "node:path";
import type { WorkspaceDir } from "@heygrady/repo-doctor";

/**
 * The repo's naming convention, read from its existing workspaces: the prefix their names put
 * before the folder name (`@football-scans/` for `@football-scans/corpus`, `` for `block-store`).
 */
export function namePrefix(siblings: readonly WorkspaceDir[], fallback: string): string {
  const counts = new Map<string, number>();
  for (const s of siblings) {
    const leaf = basename(s.dir);
    if (!s.name?.endsWith(leaf)) continue;
    const prefix = s.name.slice(0, s.name.length - leaf.length);
    counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  const best = [...counts.entries()].toSorted((a, b) => b[1] - a[1])[0];
  return best ? best[0] : fallback;
}
