import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Commit } from "./commits.ts";
import type { Versioned } from "./ecosystems/types.ts";
import { commitLine } from "./pending.ts";

const GROUPS: readonly [string, (c: Commit) => boolean][] = [
  ["Breaking changes", (c) => c.breaking],
  ["Features", (c) => !c.breaking && c.type === "feat"],
  ["Fixes", (c) => !c.breaking && c.type === "fix"],
  ["Performance", (c) => !c.breaking && c.type === "perf"],
  ["Reverts", (c) => !c.breaking && c.type === "revert"],
  // Only a content package's pending commits include docs (policy.ts, CONTENT_KINDS).
  ["Docs", (c) => !c.breaking && c.type === "docs"],
];

/**
 * One version's CHANGELOG section, conventional-changelog style: the commits grouped by what
 * they did, then any hand-written changeset summaries as notes.
 */
export function changelogSection(
  version: string,
  date: string,
  commits: readonly Commit[],
  notes: readonly string[],
): string {
  const parts = [`## ${version} (${date})`];
  for (const [title, test] of GROUPS) {
    const lines = commits.filter(test).map(commitLine);
    if (lines.length > 0) parts.push(`### ${title}`, lines.join("\n"));
  }
  if (notes.length > 0)
    parts.push("### Notes", notes.map((n) => `- ${n.trim().replaceAll("\n", "\n  ")}`).join("\n"));
  return `${parts.join("\n\n")}\n`;
}

/** Put the section at the top of the package's CHANGELOG.md, under its title. */
export function prependChangelog(root: string, pkg: Versioned, section: string): string {
  const path = `${pkg.dir}/CHANGELOG.md`;
  const full = join(root, path);
  const old = existsSync(full) ? readFileSync(full, "utf8") : `# ${pkg.name}\n`;
  const title = /^# .*\n/.exec(old);
  const head = title ? title[0] : "";
  const rest = old.slice(head.length).replace(/^\n+/, "");
  writeFileSync(full, `${head}\n${section}${rest ? `\n${rest}` : ""}`);
  return path;
}
