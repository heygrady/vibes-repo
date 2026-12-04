import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";

/**
 * The scopes every repo has beside its workspaces: what the tools commit with (`repo`,
 * `devnotes`, `version`) and the standard's other repo-wide ones.
 */
export const REPO_SCOPES: readonly string[] = [
  "repo",
  "devnotes",
  "docs",
  "deps",
  "ci",
  "release",
  "templates",
  "version",
];

/** The names of the Markdown files in a folder (a kept changeset names its own commit scope). */
function mdNames(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .map((f) => f.slice(0, -3));
}

/**
 * Every scope a commit may carry, derived from the repo: the workspace folder names (TS and
 * Python, as repo-doctor finds them), each skill under `skills/` and each kept changeset (what
 * `vibes-flow commit --plan` and the format commits scope by), the repo-wide scopes, and the
 * repo's own extras.
 */
export function allowedScopes(root: string, extra: readonly string[] = []): string[] {
  const skills = join(root, "skills");
  const skillNames = existsSync(skills)
    ? readdirSync(skills).filter(
        (n) => !n.startsWith(".") && statSync(join(skills, n)).isDirectory(),
      )
    : [];
  const changesets = [
    ...mdNames(join(root, ".changeset")),
    ...mdNames(join(root, ".changeset", "python")),
  ];
  const all = [
    ...findWorkspaceDirs(root).map((w) => basename(w.dir)),
    ...skillNames,
    ...changesets,
    ...REPO_SCOPES,
    ...extra,
  ];
  return [...new Set(all)];
}

/**
 * The scopes the commit check allows in this repo, or undefined when the scope check is off.
 * `vibes-hooks.json` `commitMsg`: `true` (the default) or `{ "scopes": { "extra": [...] } }` check
 * the derived set plus the extras; `{ "scopes": false }` turns the scope check off; `false` and
 * `{ "command": ... }` leave the message to the repo's own linter, scopes included.
 */
export function commitScopes(root: string): string[] | undefined {
  const path = join(root, "vibes-hooks.json");
  const choice = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as { commitMsg?: unknown }).commitMsg
    : undefined;
  if (choice === false) return undefined;
  if (typeof choice !== "object" || choice === null) return allowedScopes(root);
  const o = choice as { command?: unknown; scopes?: unknown };
  if (typeof o.command === "string" || o.scopes === false) return undefined;
  const extra = (o.scopes as { extra?: unknown } | undefined)?.extra;
  return allowedScopes(root, Array.isArray(extra) ? extra.map(String) : []);
}

/** The allowed scope nearest to a typo: a prefix or containment, or within two edits. */
export function nearestScope(scope: string, allowed: readonly string[]): string | undefined {
  if (!scope) return undefined;
  const near = allowed.filter((a) => a.startsWith(scope) || scope.startsWith(a));
  if (near.length === 1) return near[0];
  let best: { a: string; d: number } | undefined;
  for (const a of allowed) {
    const d = distance(scope, a);
    if (d <= 2 && (!best || d < best.d)) best = { a, d };
  }
  return best?.a;
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length] ?? 0;
}
