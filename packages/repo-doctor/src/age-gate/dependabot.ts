import { readText } from "../workspaces.ts";

export const DEPENDABOT = ".github/dependabot.yml";

const indentOf = (line: string): number => line.length - line.trimStart().length;
const unquote = (s: string): string => s.trim().replace(/^(["'])(.*)\1$/, "$2");

/** Each `updates` entry for npm, as its lines (`- package-ecosystem: "npm"` and what it owns). */
function npmUpdates(yml: string): string[][] {
  const lines = yml.split("\n");
  const out: string[][] = [];
  for (const [i, line] of lines.entries()) {
    if (!/^\s*-\s*package-ecosystem:\s*["']?npm["']?\s*(#.*)?$/.test(line)) continue;
    const dash = indentOf(line);
    let end = i + 1;
    while (end < lines.length) {
      const next = lines[end] ?? "";
      if (next.trim() !== "" && !next.trim().startsWith("#") && indentOf(next) <= dash) break;
      end++;
    }
    out.push(lines.slice(i, end));
  }
  return out;
}

/** The `cooldown` block of one update entry: its `default-days` and its `exclude` items. */
function cooldownOf(entry: readonly string[]): { days?: number; exclude: string[] } | undefined {
  const at = entry.findIndex((l) => /^\s*cooldown:\s*(#.*)?$/.test(l));
  if (at === -1) return undefined;
  const indent = indentOf(entry[at] ?? "");
  const body: string[] = [];
  for (const line of entry.slice(at + 1)) {
    if (line.trim() !== "" && indentOf(line) <= indent) break;
    body.push(line);
  }
  const days = /^\s*default-days:\s*(\d+)/m.exec(body.join("\n"))?.[1];
  const exclude: string[] = [];
  let inExclude = false;
  for (const line of body) {
    const inline = /^\s*exclude:\s*\[(.*)\]/.exec(line);
    if (inline) exclude.push(...(inline[1] ?? "").split(",").map(unquote).filter(Boolean));
    if (/^\s*exclude:\s*(#.*)?$/.test(line)) inExclude = true;
    else if (inExclude && /^\s*-\s*/.test(line))
      exclude.push(unquote(line.replace(/^\s*-\s*/, "")));
    else if (line.trim() !== "" && !line.trim().startsWith("#")) inExclude = false;
  }
  return { ...(days ? { days: Number(days) } : {}), exclude };
}

/**
 * Where `.github/dependabot.yml` disagrees with the repo's gate (gh-repo skill, Dependabot): each
 * npm update entry needs a `cooldown` of at least `days` (`default-days`) that excludes `globs`,
 * the routed scopes, so our own fresh versions are not held back there either. Empty when the
 * file is absent or has no npm entry. Read by line, like the rest; a flow-style file is not read.
 */
export function dependabotMismatch(root: string, days: number, globs: readonly string[]): string[] {
  const out: string[] = [];
  for (const entry of npmUpdates(readText(root, DEPENDABOT))) {
    const cooldown = cooldownOf(entry);
    if (cooldown?.days === undefined || cooldown.days < days)
      out.push(`cooldown default-days ${cooldown?.days ?? "unset"} (want ${days} or more)`);
    const missing = globs.filter((g) => !cooldown?.exclude.includes(g));
    if (missing.length > 0) out.push(`cooldown exclude lacks ${missing.join(", ")}`);
  }
  return [...new Set(out)];
}
