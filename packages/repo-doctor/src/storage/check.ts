import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import type { Finding, RepoRule } from "../finding.ts";
import {
  DEFAULT_SCRATCH_LEASE_DAYS,
  IGNORED,
  isoToday,
  parseAsset,
  parseSize,
  type Asset,
} from "./asset.ts";
import { archiveIsCache, cacheDir } from "./fetch-cache.ts";
import { readReferences, type References } from "./references.ts";
import { duBytes, holdsRecords } from "./measure.ts";
import { readTable } from "./table.ts";

export { duBytes, holdsRecords, isoToday };

export interface StorageOptions {
  /** The tracked table, relative to the repo root. */
  readonly doc?: string;
  /** Roots to list, relative to the repo root. */
  readonly roots?: readonly string[];
  /** Today as `YYYY-MM-DD`; injectable for tests. */
  readonly today?: string;
  /** Size in bytes of a path; injectable for tests. Only called for assets with a budget. */
  readonly sizeOf?: (abs: string) => number;
}

export interface StorageReport {
  readonly findings: Finding[];
  /** Assets seen, by designation. */
  readonly counts: Record<string, number>;
  /** Leaf assets whose only copy is here (`keep` with record `this` or none): never deleted by policy. */
  readonly soleCopies: string[];
  /** Roots that were skipped, with the reason (an unmounted archive). */
  readonly skipped: string[];
  /** Every recorded asset seen; the backup scope reads these. */
  readonly assets: Asset[];
  /** Paths with no record; the backup scope never excludes a folder that holds one. */
  readonly undesignated: string[];
  /** What the model registries point at. */
  readonly references: References;
}

/** Read-only: list the assets under the roots and report those off policy. Deletes nothing. */
export function checkStorage(repo: string, options: StorageOptions = {}): StorageReport {
  const doc = options.doc ?? "docs/storage.md";
  const roots = options.roots ?? [".local", ".archive"];
  const today = options.today ?? isoToday();
  const sizeOf = options.sizeOf ?? duBytes;
  const findings: Finding[] = [];
  const counts: Record<string, number> = {};
  const soleCopies: string[] = [];
  const skipped: string[] = [];
  const undesignated: string[] = [];
  const add = (rule: RepoRule, path: string, message: string, key?: string) =>
    findings.push({ rule, severity: "error", path, message, fixable: false, key });

  const references = readReferences(repo);
  const cache = cacheDir(repo);
  for (const p of references.problems)
    if (!p.unmounted) add("storage-bad-record", p.path, p.message);

  const { rows, problems } = readTable(join(repo, doc));
  for (const p of problems) add("storage-bad-record", doc, p);
  const exact = new Map<string, Asset>();
  const star = new Map<string, Asset>();
  const containers = new Set<string>();
  for (const r of rows) {
    if (r.path.endsWith("/*")) star.set(r.path.slice(0, -2), r);
    else exact.set(r.path, r);
    for (
      let parent = posix.dirname(r.path);
      parent !== "." && parent !== "/";
      parent = posix.dirname(parent)
    )
      containers.add(parent);
  }

  const assets: Asset[] = [];

  const visit = (
    rel: string,
    parentStar: Asset | undefined,
    familyLimit: number | undefined,
    covered = false,
  ): void => {
    const abs = join(repo, rel);
    const st = lstatSync(abs);
    const row = exact.get(rel);
    const children = star.get(rel);
    const family =
      children?.designation === "family"
        ? children
        : row?.designation === "family"
          ? row
          : undefined;
    let asset = row?.designation === "family" ? undefined : row;
    let badRecord = false;
    const container = st.isDirectory() && (family !== undefined || containers.has(rel));
    // Where the walk goes on anyway, the listing says whether there is a record: asking the disk
    // for a file that is not there is by far the slowest call here, tens of thousands of times.
    const listed =
      container || (st.isDirectory() && familyLimit !== undefined)
        ? readdirSync(abs, { withFileTypes: true })
        : undefined;
    if (!asset && st.isDirectory()) {
      const file = join(abs, "asset.json");
      // Listed but not there: a link to a record this machine's cache does not hold.
      if ((!listed || listed.some((e) => e.name === "asset.json")) && existsSync(file)) {
        const parsed = parseAsset(rel, readFileSync(file, "utf8"));
        if (typeof parsed === "string") {
          add("storage-bad-record", rel, parsed);
          undesignated.push(rel);
          badRecord = true;
        } else {
          asset = parsed;
        }
      }
    }
    if (!asset && !badRecord && !family && parentStar && parentStar.designation !== "family")
      asset = { ...parentStar, path: rel, budget: undefined };
    if (asset) {
      assets.push(asset);
      counts[asset.designation] = (counts[asset.designation] ?? 0) + 1;
      checkAsset(asset, familyLimit ?? DEFAULT_SCRATCH_LEASE_DAYS);
    }
    if (!asset && !badRecord && !container && !covered) {
      undesignated.push(rel);
      add("storage-undesignated", rel, "no asset.json, no row in the tracked table");
    }
    // In a family, look through payload directories for nested records without requiring a record
    // for every payload directory. A declared subfamily starts a new set of asset boundaries.
    // Also descend one level into directories covered by a `/*` scratch wildcard (e.g.
    // `.local/work/gpu-host/<job>/asset.json`) so per-job leases are never hidden by the parent row,
    // nor by a record of the parent's own.
    const descendScratchContainer =
      st.isDirectory() &&
      !container &&
      familyLimit === undefined &&
      parentStar?.designation === "scratch" &&
      (asset?.source === "table" || (asset?.designation === "scratch" && holdsRecords(abs)));
    // The fetch cache is one asset: what is in it came from Drive, and `evict` keeps its budget.
    if (rel === cache) return;
    if (listed || descendScratchContainer) {
      const limit = family?.maxLeaseDays ?? familyLimit ?? (family && DEFAULT_SCRATCH_LEASE_DAYS);
      const childCovered = descendScratchContainer || (!family && (covered || asset !== undefined));
      const childStar = descendScratchContainer ? undefined : children;
      const entries = listed ?? readdirSync(abs, { withFileTypes: true });
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        const child = `${rel}/${entry.name}`;
        if (IGNORED.has(entry.name)) continue;
        if (entry.isDirectory() || (container && (!childCovered || children || exact.has(child))))
          visit(child, childStar, limit, childCovered);
      }
    }
  };

  for (const root of roots) {
    const abs = join(repo, root);
    let entry;
    try {
      entry = lstatSync(abs);
    } catch {
      continue; // the repo has no such root
    }
    if (root === ".archive" && archiveIsCache(repo)) {
      skipped.push(`${root}: the fetch cache (${cache}), kept by its own budget`);
      continue;
    }
    let names: string[];
    try {
      names = readdirSync(abs); // follows a symlink; throws when the drive is unmounted
    } catch {
      skipped.push(`${root}: not mounted or unreadable`);
      continue;
    }
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const rootStar = star.get(root);
    const rootRow = exact.get(root);
    const family =
      rootStar?.designation === "family"
        ? rootStar
        : rootRow?.designation === "family"
          ? rootRow
          : undefined;
    for (const name of names.sort()) {
      if (!IGNORED.has(name))
        visit(
          `${root}/${name}`,
          rootStar,
          family && (family.maxLeaseDays ?? DEFAULT_SCRATCH_LEASE_DAYS),
        );
    }
  }

  function checkAsset(a: Asset, maxLeaseDays: number): void {
    const elsewhere = a.record !== undefined && a.record !== "this";
    if (a.designation === "keep" && !elsewhere) soleCopies.push(a.path);
    if (a.designation === "checkout" || a.designation === "archive") {
      if (!elsewhere)
        add(
          "storage-unverified",
          a.path,
          `${a.designation} with ${a.record ?? "no"} system of record: never deleted by policy; name where the official copy is`,
        );
      else if (!a.verified)
        add(
          "storage-unverified",
          a.path,
          `system of record ${a.record} is not verified (no verified date): not deletable by policy`,
        );
    }
    if (a.designation === "cache" && !a.rebuild)
      add("storage-bad-record", a.path, "cache without a rebuild command and cost");
    if (a.designation === "scratch" && !a.lease?.until) {
      add("storage-no-lease", a.path, "scratch without a lease end date");
    }
    if (a.designation === "checkout") {
      const l = a.lease;
      if (!l || (!l.until && !l.closes)) {
        add(
          "storage-no-lease",
          a.path,
          `${a.designation} without a lease (until a date, or closes a ticket)`,
        );
      } else if (!l.who || !l.why) {
        add("storage-no-lease", a.path, "checkout lease names no who and why");
      }
    }
    if (a.lease) {
      const closed =
        a.lease.closes !== undefined &&
        existsSync(join(repo, ".devnotes/tickets/closed")) &&
        readdirSync(join(repo, ".devnotes/tickets/closed")).some((f) =>
          f.startsWith(a.lease!.closes!),
        );
      const late = a.lease.until !== undefined && a.lease.until < today;
      if (late || closed) {
        const by = references.by(join(repo, a.path));
        const blocked = by
          ? `referenced by ${by}: NOT deletable by policy; move the referenced files to ` +
            `.archive/models/${by.split(" ")[0]}/, point the registry there, then expire`
          : references.problems.length > 0
            ? "NOT deletable by policy: a model registry is unreadable or the archive is away"
            : undefined;
        const deletion =
          blocked ??
          (a.designation === "scratch" && a.record !== "this"
            ? "scratch is deletable by policy"
            : elsewhere && a.verified
              ? "deletable by policy (record verified)"
              : "NOT deletable by policy: record unverified or sole copy");
        add(
          "storage-lease-expired",
          a.path,
          `lease ${late ? `ended ${a.lease.until}` : `closed with ticket ${a.lease.closes}`}; ` +
            deletion,
        );
      } else if (a.designation === "scratch" && a.lease.until) {
        const days = (Date.parse(a.lease.until) - Date.parse(today)) / 86_400_000;
        const over = days - maxLeaseDays;
        if (over > 0)
          add(
            "storage-lease-too-long",
            a.path,
            `scratch lease ends ${a.lease.until}, over its ${maxLeaseDays}-day limit by ${over} ${over === 1 ? "day" : "days"}`,
          );
      }
    }
  }

  // Budgets: a row's own budget, or a family row's budget for its folder. Only these are measured.
  const budgeted: { path: string; budget: string }[] = [];
  for (const r of rows)
    if (r.budget) budgeted.push({ path: r.path.replace(/\/\*$/, ""), budget: r.budget });
  for (const a of assets)
    if (a.source === "file" && a.budget) budgeted.push({ path: a.path, budget: a.budget });
  for (const b of budgeted) {
    const limit = parseSize(b.budget);
    if (limit === undefined) {
      add("storage-bad-record", b.path, `budget "${b.budget}" is not a size like "10 GiB"`);
      continue;
    }
    const abs = join(repo, b.path);
    if (!existsSync(abs)) continue;
    const size = sizeOf(abs);
    if (size > limit)
      findings.push({
        rule: "storage-over-budget",
        severity: "warning", // a folder's size here is no fault of the commit being checked
        path: b.path,
        message: `${(size / 2 ** 30).toFixed(1)} GiB used, over its budget of ${b.budget} by ${((size - limit) / 2 ** 30).toFixed(1)} GiB`,
        fixable: false,
      });
  }

  return { findings, counts, soleCopies, skipped, assets, undesignated, references };
}
