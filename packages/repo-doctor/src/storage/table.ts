import { existsSync, readFileSync } from "node:fs";
import { DESIGNATIONS, isDate, type Asset, type Lease, type RowDesignation } from "./asset.ts";

const clean = (cell: string): string => cell.replace(/`/g, "").trim();
const blank = (s: string): string | undefined =>
  s === "" || s === "-" || s === "—" ? undefined : s;

/**
 * The tracked table (`docs/storage.md`): the markdown table whose header has `Path` and
 * `Designation` columns. A path ending in `/*` names a folder whose children are the assets.
 * Other columns, by header name: Record, Verified, Owner, Rebuild, Budget, Lease, Max lease, and
 * Backup (`no`: out of Time Machine whatever the designation; blank: the designation decides).
 */
export function readTable(file: string): { rows: Asset[]; problems: string[] } {
  const rows: Asset[] = [];
  const problems: string[] = [];
  if (!existsSync(file)) return { rows, problems: [`${file} does not exist`] };
  const lines = readFileSync(file, "utf8").split("\n");
  let cols: string[] | undefined;
  for (const line of lines) {
    if (!line.trim().startsWith("|")) {
      cols = undefined;
      continue;
    }
    const cells = line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|");
    if (!cols) {
      const head = cells.map((c) => clean(c).toLowerCase());
      if (head.includes("path") && head.includes("designation")) cols = head;
      continue;
    }
    if (cells.every((c) => /^[\s:-]*$/.test(c))) continue;
    const get = (name: string): string | undefined => {
      const i = cols!.indexOf(name);
      return i < 0 ? undefined : blank(clean(cells[i] ?? ""));
    };
    const path = get("path")?.replace(/\/+$/, "").replace(/^\.\//, "");
    const designation = get("designation");
    if (!path) continue;
    if (!designation || ![...DESIGNATIONS, "family"].includes(designation)) {
      problems.push(
        `${path}: designation "${designation ?? ""}" is not one of ${DESIGNATIONS.join(", ")}, family`,
      );
      continue;
    }
    const lease = get("lease");
    let l: Lease | undefined;
    if (lease) {
      if (isDate(lease)) l = { until: lease };
      else if (/^\d{4}-\d{2}-\d{2}$/.test(lease))
        problems.push(`${path}: lease must be a valid YYYY-MM-DD date`);
      else l = { closes: lease };
    }
    const maxLease = get("max lease");
    let maxLeaseDays: number | undefined;
    if (maxLease !== undefined) {
      const days = /^(\d+)(?:\s+days?)?$/i.exec(maxLease)?.[1];
      const value = Number(days);
      if (designation === "family" && Number.isSafeInteger(value) && value > 0)
        maxLeaseDays = value;
      else
        problems.push(`${path}: Max lease must be a positive whole number of days on a family row`);
    }
    const backup = get("backup")?.toLowerCase();
    if (backup !== undefined && backup !== "no")
      problems.push(`${path}: Backup is "no" or blank (blank: the designation decides)`);
    rows.push({
      path,
      source: "table",
      designation: designation as RowDesignation,
      record: get("record"),
      verified: get("verified"),
      owner: get("owner"),
      rebuild: get("rebuild"),
      budget: get("budget"),
      lease: l,
      maxLeaseDays,
      ...(backup === "no" ? { backup: false } : {}),
    });
  }
  return { rows, problems };
}
