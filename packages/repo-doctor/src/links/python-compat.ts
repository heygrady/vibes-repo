import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { stringValue } from "../toml.ts";
import { findWorkspaceDirs, readText } from "../workspaces.ts";
import { normalize } from "../py-declared.ts";
import { readHost, type Host } from "./host.ts";

/**
 * Which host tag a Python consumer can take: uv locks a project for its whole `requires-python`
 * range, so a dependency whose own `requires-python` leaves out the consumer's floor breaks
 * `uv lock` (rig-core 0.20.0 needs 3.13; tecmo is on 3.12). The newest tag that admits the
 * floor is the one to pin; the newer ones it passes over are said, with their range.
 */

/** `3.12` -> `[3, 12]`. */
function parts(version: string): number[] {
  return version.split(".").map((p) => Number.parseInt(p, 10) || 0);
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** The lowest Python the consumer supports: its root `requires-python` floor, else `.python-version`. */
export function pythonFloor(root: string): string | undefined {
  const spec = stringValue(readText(root, "pyproject.toml"), "project", "requires-python");
  const floor = spec && /(?:>=|~=|==)\s*(\d+(?:\.\d+)*)/.exec(spec)?.[1];
  if (floor) return floor;
  return /^\s*(\d+\.\d+(?:\.\d+)?)/m.exec(readText(root, ".python-version"))?.[1];
}

/** Whether a `requires-python` specifier (`>=3.13`, `>=3.11,<3.14`) admits `version`. Unknown clauses pass. */
export function admits(spec: string, version: string): boolean {
  const v = parts(version);
  return spec
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .every((clause) => {
      const m = /^(>=|<=|>|<|==|!=|~=)\s*(\d+(?:\.\d+)*)(\.\*)?$/.exec(clause);
      if (!m) return true;
      const [, op, raw = "", star] = m;
      const w = parts(raw);
      // `==3.12.*` and a bare `==3.12` compare as many places as the clause names.
      const c = compare(v.slice(0, star || op === "==" || op === "!=" ? w.length : v.length), w);
      switch (op) {
        case ">=":
          return c >= 0;
        case ">":
          return c > 0;
        case "<=":
          return c <= 0;
        case "<":
          return c < 0;
        case "==":
          return c === 0;
        case "!=":
          return c !== 0;
        default: // ~=X.Y: >= X.Y and the same prefix but its last place
          return c >= 0 && compare(v.slice(0, w.length - 1), w.slice(0, -1)) === 0;
      }
    });
}

/** A tag passed over: the version range it requires. */
export interface Skipped {
  readonly tag: string;
  readonly requires: string;
}

function git(repo: string, args: readonly string[]): string {
  try {
    return execFileSync("git", args, {
      cwd: repo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return "";
  }
}

function tagsNewestFirst(repo: string, folder: string): string[] {
  return git(repo, ["tag", "--list", `${folder}@*`, "--sort=-v:refname"])
    .split("\n")
    .filter(Boolean);
}

/**
 * The newest `<folder>@<version>` tag in the host whose package admits the consumer's Python
 * floor, and the newer tags skipped. No floor known: the newest tag, nothing skipped.
 */
export function newestCompatibleTag(
  root: string,
  host: { readonly repo: string; readonly folder: string; readonly subdirectory: string },
): { tag?: string; skipped: Skipped[] } {
  const tags = tagsNewestFirst(host.repo, host.folder);
  const floor = pythonFloor(root);
  if (!floor) return { tag: tags[0], skipped: [] };
  const skipped: Skipped[] = [];
  for (const tag of tags) {
    const toml = git(host.repo, ["show", `${tag}:${host.subdirectory}/pyproject.toml`]);
    const requires = stringValue(toml, "project", "requires-python");
    if (!requires || admits(requires, floor)) return { tag, skipped };
    skipped.push({ tag, requires });
  }
  return { skipped };
}

/** One line naming the tags passed over and why, for a pin's output. */
export function skippedLine(name: string, skipped: readonly Skipped[], floor?: string): string {
  const list = skipped.map((s) => `${s.tag} (requires-python ${s.requires})`).join(", ");
  return `${name}: skipped ${list}: this repo supports Python ${floor ?? "?"} (pyproject.toml requires-python)`;
}

/**
 * The checkout of a Python package this repo neither links nor pins yet, found by its name: the
 * standard's checkout first, then each `<projects>/<repo>` with a uv member of that name. Local
 * only. Returns why not when none has it, or more than one does.
 */
export function findPyHost(name: string, projects: string, standard: string): Host | string {
  const repos = [
    standard,
    ...(existsSync(projects) ? readdirSync(projects).map((r) => join(projects, r)) : []),
  ].filter((r, i, all) => all.indexOf(r) === i && existsSync(join(r, ".git")));
  const found: Host[] = [];
  for (const repo of repos) {
    for (const d of findWorkspaceDirs(repo)) {
      if (!d.hasPyproject) continue;
      const own = stringValue(readText(repo, `${d.dir}/pyproject.toml`), "project", "name");
      if (!own || normalize(own) !== normalize(name)) continue;
      const host = readHost(join(repo, d.dir));
      if (typeof host !== "string" && !found.some((h) => h.repo === host.repo)) found.push(host);
    }
    if (found.length > 0 && repo === standard) break; // the standard's own tool: look no further
  }
  if (found.length === 1 && found[0]) return found[0];
  if (found.length > 1)
    return `${name} is a uv member in more than one checkout (${found.map((h) => h.repo).join(", ")}): link the one you mean first (repo-doctor link <path>). Nothing changed.`;
  return `${name} is neither linked nor pinned here, and no checkout under ${projects} has a uv member of that name: link it first (repo-doctor link <path>). Nothing changed.`;
}
