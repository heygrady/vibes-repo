/**
 * The repo's CI checks, read from its workflow files without a YAML parser: the job names of
 * every workflow that runs on `pull_request`. These are the contexts GitHub reports on a PR, so
 * they are what a "required status check" names. A job named with an expression (`${{ ... }}`)
 * or run as a matrix reports under names this cannot know, so it is left out.
 */
export function ciChecks(workflows: ReadonlyMap<string, string>): string[] {
  const names = new Set<string>();
  for (const text of workflows.values())
    if (onPullRequest(text)) for (const name of jobNames(text)) names.add(name);
  return [...names].toSorted();
}

/** The direct children of the block that starts after line `at`: [indent, line] pairs. */
function children(lines: readonly string[], at: number): string[] {
  const out: string[] = [];
  let indent: number | undefined;
  for (const line of lines.slice(at + 1)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const width = line.length - line.trimStart().length;
    if (width === 0) break;
    indent ??= width;
    if (width < indent) break;
    if (width === indent) out.push(line.trim());
  }
  return out;
}

const key = (line: string): string | undefined =>
  /^["']?([A-Za-z0-9_.-]+)["']?\s*:/.exec(line)?.[1];

/** `on: pull_request`, `on: [push, pull_request]`, or a `pull_request:` key under `on:`. */
export function onPullRequest(text: string): boolean {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^["']?on["']?\s*:/.test(l));
  if (at < 0) return false;
  const inline = (lines[at] ?? "").replace(/^["']?on["']?\s*:/, "").replace(/#.*$/, "");
  if (inline.trim()) return /(^|[\s,[])pull_request($|[\s,\]])/.test(inline);
  return children(lines, at).some((l) => key(l) === "pull_request" || l === "- pull_request");
}

/** Each job's `name:`, or its id when it has none; matrix and expression names are skipped. */
export function jobNames(text: string): string[] {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^jobs\s*:/.test(l));
  if (at < 0) return [];
  const out: string[] = [];
  const indent = (l: string) => l.length - l.trimStart().length;
  const jobIndent = lines.slice(at + 1).find((l) => l.trim() && !l.trim().startsWith("#"));
  if (!jobIndent) return [];
  const width = indent(jobIndent);
  for (let i = at + 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim() && indent(line) === 0) break;
    if (indent(line) !== width || !key(line.trim())) continue;
    const body = children(lines, i);
    if (body.some((l) => key(l) === "strategy")) continue;
    const named = body.find((l) => key(l) === "name");
    const name = named
      ? named.replace(/^name\s*:\s*/, "").replace(/^["']|["']$/g, "")
      : key(line.trim());
    if (name && !name.includes("${{")) out.push(name);
  }
  return out;
}
