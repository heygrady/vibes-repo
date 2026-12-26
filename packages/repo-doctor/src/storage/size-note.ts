/**
 * What the nightly pass measured, kept in `.local/size.json`, and the one line a commit hook says
 * from it: how far over its size the project is and which folders grew. Measuring takes half a
 * minute, so the hook never does it; it reads what was measured and says when.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gib } from "../machine/check.ts";

export const SIZE_FILE = ".local/size.json";
export const FREE_FLOOR = 15 * 2 ** 30;
const GREW = 2 ** 28; // 256 MiB: less is not news
const STALE_MS = 3 * 24 * 60 * 60 * 1000;

interface Measured {
  readonly at: string;
  readonly bytes: number;
  readonly folders: Readonly<Record<string, number>>;
}

export interface SizeRecord extends Measured {
  readonly budget: number;
  /** The last measurement of an earlier day, to say what grew. */
  readonly before?: Measured;
}

/** The folders of `.local/` two deep, in bytes on disk: where a project's data is. */
export function measureFolders(repo: string): Record<string, number> {
  const r = spawnSync("du", ["-xk", "-d", "2", ".local"], { cwd: repo, encoding: "utf8" });
  const sizes: Record<string, number> = {};
  for (const line of (r.stdout ?? "").split("\n")) {
    const [kib, path] = line.split("\t");
    if (path && path !== ".local") sizes[path] = Number(kib) * 1024;
  }
  // A folder's own children say it better than the folder.
  for (const path of Object.keys(sizes)) {
    const inside = Object.keys(sizes).some((p) => p.startsWith(`${path}/`));
    if (inside && path.split("/").length === 2) delete sizes[path];
  }
  return sizes;
}

export function readSize(repo: string): SizeRecord | undefined {
  try {
    return JSON.parse(readFileSync(join(repo, SIZE_FILE), "utf8")) as SizeRecord;
  } catch {
    return undefined;
  }
}

/** Keep this measurement, and the last one of an earlier day beside it. */
export function recordSize(
  repo: string,
  size: { readonly bytes: number; readonly budget: number },
  folders: Readonly<Record<string, number>>,
  now = new Date(),
): void {
  if (!existsSync(join(repo, ".local"))) mkdirSync(join(repo, ".local"));
  const at = now.toISOString();
  const held = readSize(repo);
  const sameDay = held?.at.slice(0, 10) === at.slice(0, 10);
  const last = sameDay ? held?.before : held;
  const before = last && { at: last.at, bytes: last.bytes, folders: last.folders };
  const record: SizeRecord = { at, ...size, folders, ...(before ? { before } : {}) };
  writeFileSync(join(repo, SIZE_FILE), `${JSON.stringify(record, null, 1)}\n`);
}

const listed = (items: readonly (readonly [string, number])[], sign = ""): string =>
  items.map(([path, bytes]) => `${path} ${sign}${gib(bytes)}`).join(", ");

/** The line for a project over its size, or undefined: under it, never measured, or measured too
 * long ago to be a fact about today. */
export function sizeNote(repo: string, now = Date.now()): string | undefined {
  const size = readSize(repo);
  if (!size || size.bytes <= size.budget || now - Date.parse(size.at) > STALE_MS) return undefined;
  const old = size.before?.folders;
  const grew = Object.entries(size.folders)
    .map(([path, bytes]) => [path, bytes - (old?.[path] ?? 0)] as const)
    .filter(([, more]) => old && more >= GREW)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 3);
  const top = Object.entries(size.folders)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 3);
  const what =
    grew.length > 0 && size.before
      ? `Grew since ${size.before.at.slice(5, 10)}: ${listed(grew, "+")}`
      : `Largest: ${listed(top)}`;
  return (
    `disk: this project held ${gib(size.bytes)} of its ${gib(size.budget)} on ${size.at.slice(5, 10)}. ` +
    `${what}. Before a step that writes a lot here: disk-upkeep skill, references/contract.md`
  );
}

/** The line for a disk under the machine's floor, measured now (it costs nothing). */
export function floorNote(
  repo: string,
  free = (path: string): number => {
    const s = statfsSync(path);
    return s.bavail * s.bsize;
  },
): string | undefined {
  const left = free(repo);
  if (left >= FREE_FLOOR) return undefined;
  return (
    `disk: ${gib(left)} free on this machine, under the ${gib(FREE_FLOOR)} floor: start nothing ` +
    "heavy, and clear what this session made (disk-upkeep skill)"
  );
}
