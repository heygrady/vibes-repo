/**
 * The one Conventional Commits 1.0 parser (ADR 0003): `vibes-publish` reads history with it,
 * `vibes-flow commit` and the commit-msg hook (`@heygrady/git-hooks`) check new messages with it.
 * Git history is the only input to a version, so a commit the hook lets through must be one the
 * version step counts, and a commit already made keeps the bump it was counted for.
 */
import { nearestScope } from "./scopes.ts";

/** A conventional commit, as much of it as versioning needs. */
export interface Commit {
  readonly sha: string;
  readonly type: string;
  readonly scope?: string;
  /** `!` after the type or scope, or a `BREAKING CHANGE:` footer. */
  readonly breaking: boolean;
  /** The first line, as written. */
  readonly header: string;
}

/** The types the standard's commits use (commit-everything skill), lowercase. */
export const COMMIT_TYPES: readonly string[] = [
  "feat",
  "fix",
  "refactor",
  "perf",
  "test",
  "docs",
  "style",
  "build",
  "chore",
  "ci",
  "revert",
];

/** The longest header the standard writes: commitlint config-conventional's 100 (owner, 2026-12-04). */
export const HEADER_MAX = 100;

/**
 * What history counts: a type, an optional scope, `!`, a colon and a description. Looser than
 * `STRICT` on purpose: commits made before the hook was on (`feat:x`, `Fix: y`) keep the bump
 * they were counted for (`status` names them, `lenientCommits`).
 */
const HEADER = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*\S/;
/** Conventional Commits 1.0 as the standard writes it: lowercase type, one space after the colon. */
const STRICT = /^([a-z]+)(?:\(([^()\s]+)\))?(!)?: \S/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:/m;
/** Messages git writes itself (merges, reverts, autosquash): not the author's header to check. */
const GIT_MADE = /^(Merge |Revert "|fixup! |squash! |amend! )/;

/** Parse a commit message; undefined when the header is not conventional. */
export function parseCommit(sha: string, message: string): Commit | undefined {
  const text = message.trim();
  const newline = text.indexOf("\n");
  const header = (newline === -1 ? text : text.slice(0, newline)).trim();
  const match = HEADER.exec(header);
  if (!match) return undefined;
  const body = newline === -1 ? "" : text.slice(newline + 1);
  return {
    sha,
    type: (match[1] ?? "").toLowerCase(),
    scope: match[2],
    breaking: match[3] === "!" || BREAKING_FOOTER.test(body),
    header,
  };
}

/** A header git wrote itself (`Merge ...`, `Revert "..."`, `fixup! ...`). */
export function isGitMade(header: string): boolean {
  return GIT_MADE.test(header);
}

export interface CheckOptions {
  /** Pass the messages git writes itself (the commit-msg hook does); default true. */
  readonly gitMade?: boolean;
  /**
   * The scopes a header may carry (like commitlint's `scope-enum`): each scope of `feat(a,b):` is
   * checked, no scope passes. Unset, scopes are not checked (history is never checked).
   */
  readonly scopes?: readonly string[];
}

/**
 * What is wrong with a message under Conventional Commits 1.0 and the standard's rules (a known
 * lowercase type, a header of at most 100 characters, a blank line before the body); empty means
 * it is fine. Comment lines (git's `#`) are not part of the message.
 */
export function messageProblems(text: string, o: CheckOptions = {}): string[] {
  const message = text
    .split("\n")
    .filter((l) => !l.startsWith("#"))
    .join("\n")
    .trim();
  if (!message) return ["the message is empty"];
  const [first = "", second] = message.split("\n");
  const header = first.trim();
  if ((o.gitMade ?? true) && isGitMade(header)) return [];
  const loose = HEADER.exec(header);
  if (!loose || !STRICT.test(header))
    return [`"${header}" is not a conventional header (<type>(<scope>): <what>)${hint(header)}`];
  const type = loose[1] ?? "";
  if (!COMMIT_TYPES.includes(type))
    return [`unknown type "${type}" in "${header}" (${COMMIT_TYPES.join(", ")})`];
  const problems: string[] = [];
  const scopeProblem = o.scopes ? badScopes(loose[2] ?? "", header, o.scopes) : undefined;
  if (scopeProblem) problems.push(scopeProblem);
  const caseProblem = subjectCase(header);
  if (caseProblem) problems.push(caseProblem);
  if (header.length > HEADER_MAX)
    problems.push(
      `"${header}" is ${header.length} characters; a conventional header is at most ${HEADER_MAX}`,
    );
  if (second !== undefined && second.trim() !== "")
    problems.push(`a blank line goes between the header and the body ("${header}")`);
  return problems;
}

/**
 * commitlint's `subject-case` (config-conventional: never sentence-, start-, pascal- or
 * upper-case): the subject starts with a lowercase letter. Unlike commitlint, a first word with a
 * capital past its first letter is an identifier and passes: `AGENTS.md`, `CI`, `ADR`, `README`,
 * `SKILL.md`, `MarketStore`. A word that is only its first letter capitalised (`Add`,
 * `Dependabot`) is a sentence start and is refused.
 */
function subjectCase(header: string): string | undefined {
  const subject = header.slice(header.indexOf(": ") + 2);
  const word = subject.split(/\s/)[0] ?? "";
  if (!/^\p{Lu}/u.test(word) || /\p{Lu}/u.test(word.slice(1))) return undefined;
  return `the subject of "${header}" starts with a capital; start it lowercase (an identifier such as AGENTS.md, CI or MarketStore is fine)`;
}

/** The refusal for the scopes of a header that are not allowed; undefined when all are. */
function badScopes(scope: string, header: string, allowed: readonly string[]): string | undefined {
  if (!scope) return undefined;
  const bad = scope.split(",").filter((s) => !allowed.includes(s));
  if (bad.length === 0) return undefined;
  const names = bad.map((s) => `"${s}"`).join(", ");
  const guesses = bad.flatMap((s) => nearestScope(s, allowed) ?? []);
  const maybe =
    guesses.length > 0 ? `; did you mean ${guesses.map((g) => `"${g}"`).join(", ")}` : "";
  return `unknown scope ${names} in "${header}"${maybe} (allowed: ${allowed.join(", ")}; more in vibes-hooks.json commitMsg.scopes.extra)`;
}

function hint(header: string): string {
  const loose = HEADER.exec(header);
  if (!loose) return "";
  if (/^[^:\s]+:\S/.test(header)) return ": one space after the colon";
  if (loose[1] !== loose[1]?.toLowerCase()) return ": the type is lowercase";
  return "";
}

/** Commits history counts whose header the strict check refuses now (made before it was on). */
export function lenientCommits(commits: readonly Commit[]): Commit[] {
  return commits.filter((c) => !STRICT.test(c.header));
}
