import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { matchesPath } from "./glob.ts";

/**
 * A rule turned off on purpose (a practice the repo keeps, not debt): for some paths, for a kind
 * of workspace, or repo-wide. Each says why and which ticket turns it back on.
 */
export interface OffEntry {
  readonly rule: string;
  /** Globs on repo-relative paths; a folder pattern covers what is inside it. */
  readonly paths?: readonly string[];
  /** `node`, `deno`, `py`, `none` (no manifest), or `app`, `package`, `tool`, `template`. */
  readonly kind?: string;
  /** Only findings with one of these keys (a pattern rule's match name); all of them when absent. */
  readonly keys?: readonly string[];
  readonly reason?: string;
  readonly ticket?: string;
}

/** A finding about the config itself (an `off` entry with no reason, a closed ticket). */
export interface ConfigProblem {
  readonly severity: "error" | "warning";
  readonly message: string;
}

const KIND_NAMES = new Set(["node", "deno", "py", "none", "app", "package", "tool", "template"]);
const CLOSED_DIRS = new Set(["closed", "done"]);
const CLOSED_STATUS = /^status:\s*(closed|done|completed|cancelled|superseded)\s*$/m;

/** The kinds a workspace answers to in `off` entries: its manifests' languages and its folder. */
export function kindsOf(manifests: readonly string[], folder: string): string[] {
  const langs = manifests.flatMap((m) =>
    m === "package.json"
      ? ["node"]
      : m === "pyproject.toml"
        ? ["py"]
        : m === "deno.json"
          ? ["deno"]
          : [],
  );
  return [...(langs.length === 0 ? ["none"] : langs), folder];
}

export function isOff(
  entry: OffEntry,
  rule: string,
  path: string,
  kinds: readonly string[],
  key?: string,
): boolean {
  if (entry.rule !== rule) return false;
  if (entry.kind !== undefined && !kinds.includes(entry.kind)) return false;
  if (entry.keys !== undefined && (key === undefined || !entry.keys.includes(key))) return false;
  return entry.paths === undefined || entry.paths.some((p) => matchesPath(path, p));
}

function findTicket(root: string, dir: string, file: string, depth = 0): string | undefined {
  const full = join(root, dir);
  if (depth > 6 || !existsSync(full)) return undefined;
  for (const name of readdirSync(full).toSorted()) {
    const path = `${dir}/${name}`;
    if (name === file) return path;
    if (statSync(join(root, path)).isDirectory()) {
      const found = findTicket(root, path, file, depth + 1);
      if (found) return found;
    }
  }
  return undefined;
}

/** Closed when it sits under a `closed/` or `done/` folder of `.devnotes/` or says so in its front matter. */
export function ticketClosed(root: string, ticket: string): boolean {
  const path = ticket.includes("/") ? ticket : findTicket(root, ".devnotes", `${ticket}.md`);
  if (!path || !existsSync(join(root, path))) return false;
  if (path.split("/").some((part) => CLOSED_DIRS.has(part))) return true;
  return CLOSED_STATUS.test(readFileSync(join(root, path), "utf8").split(/^---\s*$/m)[1] ?? "");
}

/**
 * The `off` entries that apply, and what is wrong with the rest. An entry with no reason or
 * ticket, an unknown rule or kind, turns nothing off (an error); one whose ticket has closed still
 * applies, with a warning to turn the rule back on.
 */
export function validateOff(
  raw: unknown,
  root: string,
  configName: string,
  knownRules: readonly string[],
): { entries: OffEntry[]; problems: ConfigProblem[] } {
  const entries: OffEntry[] = [];
  const problems: ConfigProblem[] = [];
  const list = Array.isArray(raw) ? (raw as OffEntry[]) : [];
  if (raw !== undefined && !Array.isArray(raw))
    problems.push({ severity: "error", message: `${configName} "off" must be a list.` });
  list.forEach((entry, i) => {
    const at = `${configName} off[${i}] (${entry.rule ?? "no rule"})`;
    const error = (message: string): void =>
      void problems.push({ severity: "error", message: `${at}: ${message}` });
    if (!knownRules.includes(entry.rule))
      return error(`unknown rule; known: ${knownRules.join(", ")}.`);
    if (entry.kind !== undefined && !KIND_NAMES.has(entry.kind))
      return error(`unknown kind "${entry.kind}"; one of ${[...KIND_NAMES].join(", ")}.`);
    if (
      entry.keys !== undefined &&
      (!Array.isArray(entry.keys) || !entry.keys.every((k) => typeof k === "string"))
    )
      return error('"keys" must be a list of finding keys.');
    if (!entry.reason?.trim() || !entry.ticket?.trim())
      return error("needs a reason and a ticket; until then it turns nothing off.");
    if (ticketClosed(root, entry.ticket))
      problems.push({
        severity: "warning",
        message: `${at}: ticket ${entry.ticket} is closed; turn the rule back on.`,
      });
    entries.push(entry);
  });
  return { entries, problems };
}
