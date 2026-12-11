import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { matchesPath } from "../glob.ts";
import type { ConfigProblem } from "../off.ts";
import { stripPyComments, stripTsComments } from "../syntax.ts";
import type { Violation } from "../violation.ts";
import { CONFIG_RULE, RULES } from "./names.ts";

/**
 * A pattern rule, declared in `code-rules.json` `patterns` (no code per rule): a regex over the
 * files a glob picks, each match a finding that rides the shared baseline and `off`. It replaces
 * a hand-written "only shrinks" allowlist guard test (docs/patterns.md).
 */
export interface PatternRule {
  /** The rule's name: findings, `off` entries and baseline ids use it. */
  readonly name: string;
  readonly files: readonly string[];
  readonly exclude: readonly string[];
  /** Test files are skipped unless this is true. */
  readonly tests: boolean;
  /** One expression (no key) or several, each named: the name is the finding's key. */
  readonly matchers: readonly { readonly key?: string; readonly re: RegExp }[];
  /** `code`: comments (and Python docstrings) blanked first; `text`: the raw file. */
  readonly in: "code" | "text";
  /** One finding per match (counts ratchet), or one per file and key (presence). */
  readonly count: boolean;
  readonly severity: "error" | "warning";
  readonly message: string;
}

const NAME = /^[a-z][a-z0-9-]*$/;
const FLAGS = /^[imsuv]*$/;
const TS_LIKE = /\.(?:[cm]?[jt]sx?|astro)$/;
const TEST_NAME = /(?:^|[._-])(?:test|spec)\.[cm]?[jt]sx?$|^test_.*\.py$|_test\.py$|^conftest\.py$/;
const TEST_DIRS = new Set(["tests", "test", "__tests__", "testing", "fixtures", "e2e"]);

/**
 * A test file, as the guards this kind replaces skipped them: `*_test.ts`, `*.test.ts`,
 * `*.spec.ts`, `test_*.py`, `*_test.py`, `conftest.py`, or anything under a folder named
 * `tests`, `test`, `__tests__`, `testing`, `fixtures` or `e2e`.
 */
export function isTestFile(path: string): boolean {
  const parts = path.split("/");
  return TEST_NAME.test(posix.basename(path)) || parts.slice(0, -1).some((p) => TEST_DIRS.has(p));
}

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");

function compile(
  source: unknown,
  flags: string,
  at: string,
  error: (m: string) => undefined,
): RegExp | undefined {
  if (typeof source !== "string" || source === "") return error(`${at} must be a regex string.`);
  try {
    return new RegExp(source, `${flags}gd`);
  } catch (caught) {
    return error(`${at} is not a valid regex: ${(caught as Error).message}`);
  }
}

/** One `patterns` entry: the rule, or undefined after reporting what is wrong with it. */
function parseRule(
  raw: Record<string, unknown>,
  at: string,
  taken: Set<string>,
  error: (m: string) => undefined,
): PatternRule | undefined {
  const name = raw.name;
  if (typeof name !== "string" || !NAME.test(name))
    return error("needs a name in lower-case words joined by hyphens.");
  if (RULES.includes(name) || name === CONFIG_RULE)
    return error("takes a built-in rule's name; pick another.");
  if (taken.has(name)) return error("has the name of another pattern rule.");
  taken.add(name);
  if (!isStringList(raw.files) || raw.files.length === 0)
    return error('needs "files": a list of globs.');
  if (raw.exclude !== undefined && !isStringList(raw.exclude))
    return error('"exclude" must be a list of globs.');
  const flags = raw.flags ?? "";
  if (typeof flags !== "string" || !FLAGS.test(flags))
    return error('"flags" may hold only i, m, s, u and v.');
  if (raw.in !== undefined && raw.in !== "code" && raw.in !== "text")
    return error('"in" is "code" or "text".');
  for (const key of ["count", "tests"])
    if (raw[key] !== undefined && typeof raw[key] !== "boolean")
      return error(`"${key}" is true or false.`);
  if (raw.severity !== undefined && raw.severity !== "error" && raw.severity !== "warning")
    return error('"severity" is "error" or "warning".');
  if (typeof raw.message !== "string" || !raw.message.trim())
    return error('needs a "message": what to do instead.');
  const named = typeof raw.match === "object" && raw.match !== null && !Array.isArray(raw.match);
  const sources = named
    ? Object.entries(raw.match as Record<string, unknown>)
    : [[undefined, raw.match] as const];
  if (sources.length === 0) return error('"match" names no regex.');
  const matchers: { key?: string; re: RegExp }[] = [];
  for (const [key, source] of sources) {
    if (key !== undefined && !/^\S+$/.test(key))
      return error(`"match" key "${key}" may not hold spaces.`);
    const re = compile(source, flags, key ? `"match.${key}"` : '"match"', error);
    if (!re) return undefined;
    matchers.push({ ...(key !== undefined && { key }), re });
  }
  return {
    name,
    files: raw.files,
    exclude: raw.exclude ?? [],
    tests: raw.tests === true,
    matchers,
    in: raw.in === "text" ? "text" : "code",
    count: raw.count === true,
    severity: raw.severity === "warning" ? "warning" : "error",
    message: raw.message.trim(),
  };
}

/**
 * The `patterns` entries that check, and what is wrong with the rest. A broken entry checks
 * nothing and is a `config` error (so the baseline commands refuse to run until it is fixed).
 */
export function validatePatterns(
  raw: unknown,
  configName: string,
): { rules: PatternRule[]; problems: ConfigProblem[] } {
  const rules: PatternRule[] = [];
  const problems: ConfigProblem[] = [];
  if (raw === undefined) return { rules, problems };
  if (!Array.isArray(raw)) {
    problems.push({ severity: "error", message: `${configName} "patterns" must be a list.` });
    return { rules, problems };
  }
  const taken = new Set<string>();
  raw.forEach((entry: unknown, i) => {
    const item = (typeof entry === "object" && entry !== null ? entry : {}) as Record<
      string,
      unknown
    >;
    const at = `${configName} patterns[${i}] (${typeof item.name === "string" ? item.name : "no name"})`;
    const error = (message: string): undefined =>
      void problems.push({ severity: "error", message: `${at}: ${message}` });
    const rule = parseRule(item, at, taken, error);
    if (rule) rules.push(rule);
  });
  return { rules, problems };
}

/** Whether the rule reads this file: a `files` glob picks it, no `exclude` does, tests aside. */
export function patternCovers(rule: PatternRule, path: string): boolean {
  if (!rule.tests && isTestFile(path)) return false;
  if (!rule.files.some((glob) => matchesPath(path, glob))) return false;
  return !rule.exclude.some((glob) => matchesPath(path, glob));
}

/** The text a rule reads: with comments blanked (line breaks kept) for `in: "code"`. */
function readable(rule: PatternRule, path: string, text: string): string {
  if (rule.in === "text") return text;
  if (path.endsWith(".py")) return stripPyComments(text);
  return TS_LIKE.test(path) ? stripTsComments(text) : text;
}

/** A 1-based line for a character offset: one pass over the text, then a binary search. */
function lineFinder(text: string): (at: number) => number {
  const starts = [0];
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  return (at) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((starts[mid] as number) <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

export interface PatternHit {
  /** The finding's key: the match name, the `key` group, both (`name value`), or none. */
  readonly key?: string;
  readonly line: number;
}

/** Every match of the rule in one file's text, in order. */
export function patternHits(
  rule: PatternRule,
  path: string,
  text: string,
  code: string = readable(rule, path, text),
): PatternHit[] {
  const lineOf = lineFinder(code);
  const hits: (PatternHit & { at: number })[] = [];
  for (const { key, re } of rule.matchers) {
    for (const match of code.matchAll(re)) {
      if (match[0] === "") continue;
      const group = match.groups?.key;
      const id = [key, group].filter(Boolean).join(" ") || undefined;
      const line = lineOf(match.index);
      hits.push({ ...(id !== undefined && { key: id }), line, at: match.index });
    }
  }
  return hits.toSorted((a, b) => a.at - b.at).map(({ key, line }) => ({ key, line }));
}

/** One rule's findings in one file: each hit (`count`), or the first hit per key. */
function fileFindings(rule: PatternRule, path: string, hits: readonly PatternHit[]): Violation[] {
  const shown = rule.count
    ? hits.map((hit) => ({ hit, more: 0 }))
    : [...Map.groupBy(hits, (h) => h.key ?? "").values()].map((group) => ({
        hit: group[0] as PatternHit,
        more: group.length - 1,
      }));
  return shown.map(({ hit, more }) => ({
    rule: rule.name,
    severity: rule.severity,
    path,
    ...(hit.key !== undefined && { key: hit.key }),
    message: `${hit.key ? `${hit.key}: ` : ""}${rule.message} (line ${hit.line}${more > 0 ? ` and ${more} more` : ""})`,
  }));
}

/** Every pattern rule's findings over the repo's files (`repoFiles`). */
export function checkPatterns(
  root: string,
  rules: readonly PatternRule[],
  files: readonly string[],
): Violation[] {
  if (rules.length === 0) return [];
  const violations: Violation[] = [];
  for (const path of files) {
    const covering = rules.filter((rule) => patternCovers(rule, path));
    if (covering.length === 0) continue;
    const text = readFileSync(join(root, path), "utf8");
    // Comment-blanked text is the same for every `in: "code"` rule: strip it once per file.
    let code: string | undefined;
    for (const rule of covering) {
      const read = rule.in === "text" ? text : (code ??= readable(rule, path, text));
      violations.push(...fileFindings(rule, path, patternHits(rule, path, text, read)));
    }
  }
  return violations;
}
