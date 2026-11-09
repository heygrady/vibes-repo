import { parseCommit } from "@heygrady/publish";
import type { HookOutcome } from "./hooks.ts";

/** The types the standard's commits use (commit-everything skill, step 5). */
const TYPES = new Set([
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
]);
const MAX = 72;
/** Messages git writes itself; they are not the author's header to check. */
const GIT_MADE = /^(Merge |Revert "|fixup! |squash! |amend! )/;

/**
 * The built-in commit-msg check (opt-in, `vibes-hooks.json` `"commitMsg": true`): the header is
 * conventional, of a known type, and at most 72 characters. Comment lines are git's, not the message.
 */
export function commitMsg(text: string): HookOutcome {
  const message = text
    .split("\n")
    .filter((l) => !l.startsWith("#"))
    .join("\n")
    .trim();
  const refuse = (why: string): HookOutcome => ({ lines: [`refused: ${why}`], exitCode: 1 });
  if (!message) return refuse("the message is empty");
  const header = message.split("\n")[0]!.trim();
  if (GIT_MADE.test(header)) return { lines: [], exitCode: 0 };
  const parsed = parseCommit("", message);
  if (!parsed) return refuse(`"${header}" is not a conventional header: <type>(<scope>): <what>`);
  if (!TYPES.has(parsed.type))
    return refuse(`unknown type "${parsed.type}" in "${header}" (${[...TYPES].join(", ")})`);
  if (header.length > MAX)
    return refuse(`the header is ${header.length} characters; at most ${MAX} ("${header}")`);
  return { lines: [], exitCode: 0 };
}
