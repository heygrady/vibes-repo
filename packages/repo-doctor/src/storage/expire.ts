import { appendFileSync, lstatSync, realpathSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { SAVED_LIST } from "./asset.ts";
import { checkStorage, duBytes, isoToday, type StorageOptions } from "./check.ts";
import { cacheDir, fetchCache, type FetchCache } from "./fetch-cache.ts";
import { containsWeights, heldInside, keptBy, trackedReader } from "./guards.ts";
import { lookAt } from "./look.ts";
import { newestWrite } from "./measure.ts";
import { openPathsOf } from "./open-files.ts";
import { readProjectBudget, unitsThatLeave } from "./project-budget.ts";
import { saveCommands, saveFolder, type SaveCommands } from "./save.ts";

export interface ExpireOptions extends StorageOptions {
  /** Actually delete expired scratch folders; false (default) is a dry run. */
  readonly apply?: boolean;
  /** Allow deleting expired scratch folders that contain model weights files. */
  readonly includeWeights?: boolean;
  /** An rclone path: each folder is saved there and checked before it is deleted. */
  readonly saveTo?: string;
  /** The same, for a folder with a game ROM, which never goes to Drive (a NAS). */
  readonly saveRomsTo?: string;
  /** The commands a save runs; injectable for tests. */
  readonly commands?: SaveCommands;
  /** The tracked code file that names a folder, if any; injectable for tests. */
  readonly readerOf?: (repo: string, path: string) => string | undefined;
  /** The repo's fetch cache, `null` for none; by default what `storage/homes.json` declares. */
  readonly fetch?: FetchCache | null;
  /** The open paths, `lsof -Fn` text, empty when they cannot be listed; injectable for tests. */
  readonly openPaths?: () => string;
  /** When anything in a folder was last written, in ms; injectable for tests. */
  readonly lastWrite?: (abs: string) => number;
  /** The time a folder's last use is held against, in ms; injectable for tests. */
  readonly now?: () => number;
}

export interface ExpiredItem {
  readonly path: string;
  readonly bytes: number;
  readonly until?: string;
  /** It left because the project was over its budget, not because a lease ended. */
  readonly overBudget?: boolean;
  readonly deleted: boolean;
  /** Where its archive is, when it was saved first. */
  readonly savedTo?: string;
}

export interface SkippedExpiredItem {
  readonly path: string;
  readonly reason: string;
  /** Its size, when it is over its lease only because of its reader. */
  readonly bytes?: number;
  /** The code file that names it, in a repo with no fetch cache to bring it back. */
  readonly reader?: string;
  /** A save or delete that went wrong, unlike a folder policy keeps. */
  readonly failed?: boolean;
}

/** The whole project folder against its budget, after this pass. */
export interface ProjectSize {
  readonly bytes: number;
  readonly budget: number;
}

export interface ExpireReport {
  readonly applied: boolean;
  /** Only in a repo whose tracked doc declares a project budget, with `saveTo`. */
  readonly project?: ProjectSize;
  readonly removed: ExpiredItem[];
  readonly skipped: SkippedExpiredItem[];
  readonly bytesFreed: number;
}

/** With `saveTo`, a folder written this recently is in use, whatever its lease says. */
const IN_USE_MS = 2 * 24 * 60 * 60 * 1000;

/** A folder read or written this recently is in use, whatever the project's size. */
const USED_MS = 24 * 60 * 60 * 1000;

/** A smaller folder stays when the project is over: saving one takes half a minute and frees nothing. */
const WORTH_BYTES = 16 * 2 ** 20;

export { newestWrite, trackedReader };

/** Remove expired `scratch` assets (dry run by default), skipping symlinks, sole copies,
 * folders a model registry references (all, while a registry cannot be read), and weights unless
 * `includeWeights` is set. With `saveTo`, each folder is first saved to Drive and checked
 * (`saveFolder`): weights go too; a folder written in the last two days or with a file open stays,
 * and one that could not be saved is kept and reported as failed. A folder that tracked code names
 * is filed at its own path instead, where the repo's fetch cache brings it back from; without one
 * it stays, with its size and the reader. The fetch cache's own folder is left to `evict`.
 *
 * With `saveTo` and a project budget in the tracked doc (`project-budget.ts`), a project still over
 * it then lets go of the folders its table says may leave, the longest unused first, whatever their
 * leases: nothing read or written in the last day, and each saved and checked the same way. */
export function expireStorage(repo: string, options: ExpireOptions = {}): ExpireReport {
  const apply = options.apply ?? false;
  const includeWeights = options.includeWeights ?? false;
  const sizeOf = options.sizeOf ?? duBytes;
  const { saveTo, saveRomsTo } = options;
  const commands = options.commands ?? saveCommands;
  const readerOf = options.readerOf ?? trackedReader;
  const lastWrite = options.lastWrite ?? newestWrite;
  const fetch = options.fetch === undefined ? fetchCache(repo) : (options.fetch ?? undefined);
  const cache = fetch?.dir ?? cacheDir(repo);
  const now = options.now ?? Date.now;
  let opened: string | undefined;
  const openPaths = (): string => (opened ??= (options.openPaths ?? openPathsOf)());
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
  let skipped: SkippedExpiredItem[] = [];
  let bytesFreed = 0;
  const remove = (item: Omit<ExpiredItem, "deleted">, real: string): void => {
    if (apply) rmSync(real, { recursive: true, force: true });
    if (apply && item.savedTo) {
      const line = [today, item.path, item.bytes, item.savedTo].join("\t");
      appendFileSync(join(repo, ".local", SAVED_LIST), `${line}\n`);
    }
    removed.push({ ...item, deleted: apply });
    bytesFreed += item.bytes;
  };
  /** Filed together at the end: one folder takes half a minute, nearly all of it waiting. */
  let toFile: { item: Omit<ExpiredItem, "deleted">; real: string }[] = [];

  /** Every guard but the lease: the folder leaves, or a line says why it stays. */
  const leave = (path: string, why: { until?: string; overBudget?: boolean }): void => {
    const skip = (reason: string, more: Partial<SkippedExpiredItem> = {}): void =>
      void skipped.push({ path, reason, ...more });
    const abs = join(repo, path);
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      return;
    }
    if (st.isSymbolicLink()) return skip("refused: symlink");
    const by = references.by(abs);
    if (by) return skip(`refused: referenced by ${by} (model registry)`);
    if (unread) return skip(`refused: cannot read the registry ${unread}`);
    const real = realpathSync(abs);
    if (!real.startsWith(`${repoReal}/`)) return skip("refused: resolves outside repo");
    const guard = why.overBudget ? keptBy : (dir: string) => heldInside(dir, today);
    const held = st.isDirectory() ? guard(real) : undefined;
    if (held) return skip(held);
    if (!includeWeights && !saveTo && st.isDirectory() && containsWeights(real))
      return skip("holds model weights (pass --include-weights to remove)");
    if (saveTo && !why.overBudget && Date.now() - lastWrite(real) < IN_USE_MS)
      return skip("written in the last two days");
    const { roms, links } = lookAt(real);
    const to = roms > 0 ? saveRomsTo : saveTo;
    if (roms > 0 && !to)
      return skip(`holds ${roms} game ROM(s), which never go to Drive`, { bytes: sizeOf(real) });
    if (saveTo) {
      const list = openPaths();
      if (!list) return skip("cannot list open files");
      if (list.includes(`${real}/`) || list.includes(`${real}\n`))
        return skip("a file in it is open");
    }
    const reader = saveTo ? readerOf(repo, path) : undefined;
    const bytes = sizeOf(real);
    if (reader && roms > 0)
      return skip(`named by ${reader}, and its ${roms} game ROM(s) never go to Drive`, { bytes });
    if (reader && !fetch) {
      const reason = `over its lease, kept: named by ${reader}, and no fetch cache can bring it back`;
      return skip(reason, { bytes, reader });
    }
    if (reader && links > 0)
      return skip(`named by ${reader}, and its ${links} file link(s) cannot be filed`, { bytes });
    const item = { path, bytes, ...why };
    if (apply && reader) {
      toFile.push({ item, real });
      return;
    }
    let savedTo: string | undefined;
    if (apply && to) {
      const parent = dirname(path).replace(/^\.local\/?/u, "");
      try {
        savedTo = saveFolder(real, [to, today, parent].filter(Boolean).join("/"), commands);
      } catch (error) {
        const said = error instanceof Error ? error.message : String(error);
        return skip(`kept, not saved: ${said}`, { failed: true });
      }
    }
    remove({ ...item, savedTo }, real);
  };

  const fileThem = (): void => {
    if (!fetch || toFile.length === 0) return;
    const started = Date.now();
    const filed = fetch.file(toFile.map(({ item }) => item.path));
    for (const { item, real } of toFile) {
      const done = filed.get(item.path) ?? { failed: "not filed" };
      if ("failed" in done) {
        const reason = `kept, not saved: ${done.failed}`;
        skipped.push({ path: item.path, reason, failed: true });
      } else if (lastWrite(real) >= started) {
        skipped.push({ path: item.path, reason: "written while it was being saved" });
      } else {
        remove({ ...item, savedTo: done.at }, real);
      }
    }
    toFile = [];
  };

  const inCache = (path: string): boolean =>
    cache !== undefined && (path === cache || path.startsWith(`${cache}/`));
  for (const asset of report.assets) {
    if (!expiredPaths.has(asset.path) || inCache(asset.path)) continue;
    if (toFile.some(({ item }) => asset.path.startsWith(`${item.path}/`))) continue;
    if (asset.designation !== "scratch" || asset.record === "this") {
      const record = asset.record === "this" ? ", record=this" : "";
      const reason = `not deletable scratch (${asset.designation}${record})`;
      skipped.push({ path: asset.path, reason });
      continue;
    }
    leave(asset.path, { until: asset.lease?.until });
  }
  fileThem();

  const doc = options.doc ?? "docs/storage.md";
  const budget = saveTo ? readProjectBudget(join(repo, doc)) : undefined;
  for (const reason of budget?.problems ?? []) skipped.push({ path: doc, reason, failed: true });
  if (!budget || budget.problems.length > 0)
    return { applied: apply, removed, skipped, bytesFreed };

  // What a dry run would have deleted is still on the disk.
  const before = sizeOf(repo) - (apply ? 0 : bytesFreed);
  const freed = bytesFreed;
  const over = (): boolean =>
    before - (bytesFreed - freed) - toFile.reduce((n, f) => n + f.item.bytes, 0) > budget.bytes;
  if (over()) {
    const done = new Set([...removed, ...skipped.filter((s) => s.failed)].map((i) => i.path));
    for (const unit of unitsThatLeave(repo, budget, today)) {
      if (!over() || now() - unit.used < USED_MS) break; // the rest was used later still
      if (done.has(unit.path) || inCache(unit.path)) continue;
      if (sizeOf(join(repo, unit.path)) < WORTH_BYTES) continue;
      skipped = skipped.filter((s) => s.path !== unit.path); // one line for each folder
      const row = report.assets.find((a) => a.path === unit.path && a.source === "table");
      if (row && row.designation !== "scratch" && row.designation !== "cache")
        skipped.push({ path: unit.path, reason: `its row in ${doc} says ${row.designation}` });
      else leave(unit.path, { overBudget: true });
    }
    fileThem();
  }
  const project = { bytes: before - (bytesFreed - freed), budget: budget.bytes };
  return { applied: apply, removed, skipped, bytesFreed, project };
}
