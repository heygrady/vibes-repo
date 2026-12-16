import { existsSync, lstatSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface InitWorkOptions {
  /** Root folder under repo to scaffold missing `asset.json` files (default `.local/work`). */
  readonly workRoot?: string;
  /** Default scratch lease duration in days (default 3). */
  readonly leaseDays?: number;
  /** Today as `YYYY-MM-DD`; injectable for tests. */
  readonly today?: string;
}

const CONTAINERS = new Set(["gpu-host"]);

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** Scaffold `asset.json` (`designation: "scratch"`, 3-day default lease) on any real directory
 * under `.local/work/` (and `.local/work/gpu-host/`) that lacks one. Skips symlinks. */
export function initWorkAssets(repo: string, options: InitWorkOptions = {}): string[] {
  const workRoot = options.workRoot ?? ".local/work";
  const leaseDays = options.leaseDays ?? 3;
  const today = options.today ?? isoToday();
  const until = addDays(today, leaseDays);
  const absRoot = join(repo, workRoot);
  if (!existsSync(absRoot)) return [];
  const created: string[] = [];

  const scan = (relDir: string, allowContainers: boolean): void => {
    const absDir = join(repo, relDir);
    for (const entry of readdirSync(absDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
      const childRel = `${relDir}/${entry.name}`;
      if (allowContainers && CONTAINERS.has(entry.name)) {
        scan(childRel, false);
        continue;
      }
      const childAbs = join(repo, childRel);
      const st = lstatSync(childAbs);
      if (st.isSymbolicLink()) continue;
      const recordPath = join(childAbs, "asset.json");
      if (existsSync(recordPath)) continue;
      const body = {
        designation: "scratch",
        lease: {
          who: "repo-doctor storage --init",
          why: "working scratch",
          until,
        },
      };
      writeFileSync(recordPath, `${JSON.stringify(body, null, 2)}\n`, "utf8");
      created.push(childRel);
    }
  };

  scan(workRoot, true);
  return created;
}
