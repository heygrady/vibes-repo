import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Finding, RepoRule } from "../finding.ts";
import { parseAsset, parseSize, type Asset } from "./asset.ts";
import { readTable } from "./table.ts";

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
  /** Every leaf asset seen (with `.local` and `.archive` paths); the backup scope reads these. */
  readonly assets: Asset[];
  /** Paths with no record; the backup scope never excludes a folder that holds one. */
  readonly undesignated: string[];
}

const IGNORED = new Set([".DS_Store", "asset.json", "AGENTS.md", "CLAUDE.md"]);

/** `du -sk`, in bytes. The only slow call, made only for assets with a budget. */
export function duBytes(abs: string): number {
  const out = execFileSync("du", ["-sk", abs], { encoding: "utf8", timeout: 120_000 });
  return Number(out.split(/\s/)[0]) * 1024;
}

const isoToday = (): string => new Date().toISOString().slice(0, 10);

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

  const { rows, problems } = readTable(join(repo, doc));
  for (const p of problems) add("storage-bad-record", doc, p);
  const exact = new Map<string, Asset>();
  const star = new Map<string, Asset>();
  for (const r of rows) {
    if (r.path.endsWith("/*")) star.set(r.path.slice(0, -2), r);
    else exact.set(r.path, r);
  }

  const leaves: Asset[] = [];

  const visit = (rel: string, parentStar: Asset | undefined): void => {
    const abs = join(repo, rel);
    const st = lstatSync(abs);
    let asset = exact.get(rel);
    if (!asset && st.isDirectory()) {
      const file = join(abs, "asset.json");
      if (existsSync(file)) {
        const parsed = parseAsset(rel, readFileSync(file, "utf8"));
        if (typeof parsed === "string") {
          add("storage-bad-record", rel, parsed);
          return;
        }
        asset = parsed;
      }
    }
    if (!asset && parentStar && parentStar.designation !== "family")
      asset = { ...parentStar, path: rel, budget: undefined };
    if (asset) {
      leaves.push(asset);
      return;
    }
    const children = star.get(rel);
    const below = rows.some((r) => r.path.startsWith(`${rel}/`));
    if ((children || below) && st.isDirectory()) {
      for (const name of readdirSync(abs).sort()) {
        if (!IGNORED.has(name)) visit(`${rel}/${name}`, children);
      }
      return;
    }
    undesignated.push(rel);
    add("storage-undesignated", rel, "no asset.json, no row in the tracked table");
  };

  for (const root of roots) {
    const abs = join(repo, root);
    let entry;
    try {
      entry = lstatSync(abs);
    } catch {
      continue; // the repo has no such root
    }
    let names: string[];
    try {
      names = readdirSync(abs); // follows a symlink; throws when the drive is unmounted
    } catch {
      skipped.push(`${root}: not mounted or unreadable`);
      continue;
    }
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    for (const name of names.sort()) {
      if (!IGNORED.has(name)) visit(`${root}/${name}`, star.get(root));
    }
  }

  for (const a of leaves) {
    counts[a.designation] = (counts[a.designation] ?? 0) + 1;
    checkAsset(a);
  }

  function checkAsset(a: Asset): void {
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
    if (a.designation === "checkout" || a.designation === "scratch") {
      const l = a.lease;
      if (!l || (!l.until && !l.closes)) {
        add(
          "storage-no-lease",
          a.path,
          `${a.designation} without a lease (until a date, or closes a ticket)`,
        );
      } else if (a.designation === "checkout" && (!l.who || !l.why)) {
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
        const nuke = a.designation === "scratch" || (elsewhere && a.verified);
        add(
          "storage-lease-expired",
          a.path,
          `lease ${late ? `ended ${a.lease.until}` : `closed with ticket ${a.lease.closes}`}; ` +
            (nuke
              ? "deletable by policy (record verified)"
              : "NOT deletable by policy: record unverified or sole copy"),
        );
      }
    }
  }

  // Budgets: a row's own budget, or a family row's budget for its folder. Only these are measured.
  const budgeted: { path: string; budget: string }[] = [];
  for (const r of rows)
    if (r.budget) budgeted.push({ path: r.path.replace(/\/\*$/, ""), budget: r.budget });
  for (const a of leaves)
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
      add(
        "storage-over-budget",
        b.path,
        `${(size / 2 ** 30).toFixed(1)} GiB used, over its budget of ${b.budget} by ${((size - limit) / 2 ** 30).toFixed(1)} GiB`,
      );
  }

  return { findings, counts, soleCopies, skipped, assets: leaves, undesignated };
}
