/**
 * The budget of a whole project folder, and what leaves first when it is over: a table in the
 * tracked doc (`docs/storage.md`) with the columns `Path` and `Over budget`. Time alone does not
 * keep a disk free: a busy week writes more than a week's lease lets go.
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { IGNORED, isDate, parseSize } from "./asset.ts";
import { lookAt, type Look } from "./look.ts";
import { holdsRecords } from "./measure.ts";

export interface ProjectBudget {
  /** What the whole project folder may hold, in bytes. */
  readonly bytes: number;
  /** Folders whose children leave, the longest unused first (`<dir>/*` rows). */
  readonly leaves: readonly string[];
  /** Paths that stay, with the last day of it when there is one. */
  readonly stays: ReadonlyMap<string, string | undefined>;
  readonly problems: readonly string[];
}

const cell = (text: string | undefined): string => (text ?? "").replace(/`/g, "").trim();

/** The table's budget, or undefined when the doc has none: such a project is never trimmed. */
export function readProjectBudget(doc: string): ProjectBudget | undefined {
  if (!existsSync(doc)) return undefined;
  const leaves: string[] = [];
  const stays = new Map<string, string | undefined>();
  const problems: string[] = [];
  let bytes: number | undefined;
  let cols: string[] | undefined;
  for (const line of readFileSync(doc, "utf8").split("\n")) {
    if (!line.trim().startsWith("|")) {
      cols = undefined;
      continue;
    }
    const cells = line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|");
    if (!cols) {
      cols = cells.map((c) => cell(c).toLowerCase());
      continue;
    }
    const at = cols.indexOf("over budget");
    if (at < 0 || !cols.includes("path") || cells.every((c) => /^[\s:-]*$/.test(c))) continue;
    const path = cell(cells[cols.indexOf("path")]).replace(/\/+$/, "");
    const says = cell(cells[at]);
    const until = /^stays until (\S+)$/.exec(says)?.[1];
    if (path === ".") {
      bytes = parseSize(says);
      if (bytes === undefined) problems.push(`the project: "${says}" is not a size like "10 GiB"`);
    } else if (!path.startsWith(".local/"))
      problems.push(`${path}: only paths under .local/ leave`);
    else if (says === "leaves" && path.endsWith("/*")) leaves.push(path.slice(0, -2));
    else if (says === "stays" || (until && isDate(until))) stays.set(path, until);
    else
      problems.push(
        `${path}: "${says}" is not leaves (on a <folder>/* row), stays or stays until <date>`,
      );
  }
  return bytes === undefined && problems.length === 0
    ? undefined
    : { bytes: bytes ?? Infinity, leaves, stays, problems };
}

export interface Unit extends Look {
  readonly path: string;
}

const within = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

/** What may leave, the longest unused first: the children of the `leaves` folders, and where a
 * child holds folders with their own records, those. Nothing with a path that stays in it. */
export function unitsThatLeave(repo: string, budget: ProjectBudget, today: string): Unit[] {
  const staying = [...budget.stays].filter(([, until]) => !until || until >= today);
  const units = new Map<string, Unit>();
  const add = (path: string, deeper: boolean): void => {
    const abs = join(repo, path);
    const st = lstatSync(abs);
    if (st.isSymbolicLink()) return;
    if (deeper && st.isDirectory() && holdsRecords(abs)) {
      for (const name of readdirSync(abs)) if (!IGNORED.has(name)) add(`${path}/${name}`, false);
      return;
    }
    if (staying.some(([stay]) => within(path, stay) || within(stay, path))) return;
    units.set(path, { path, ...lookAt(abs) });
  };
  for (const folder of budget.leaves) {
    if (!existsSync(join(repo, folder))) continue;
    for (const name of readdirSync(join(repo, folder)))
      if (!IGNORED.has(name)) add(`${folder}/${name}`, true);
  }
  return [...units.values()].toSorted((a, b) => a.used - b.used);
}
