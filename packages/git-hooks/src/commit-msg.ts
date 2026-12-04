import { commitScopes, messageProblems } from "@heygrady/publish";
import type { HookOutcome } from "./hooks.ts";

/**
 * The built-in commit-msg check (on by default, `vibes-hooks.json` `"commitMsg"`): the shared
 * Conventional Commits 1.0 check from `@heygrady/publish`, the one the version step counts with
 * (ADR 0003): a known lowercase type, one space after the colon, a header of at most 100
 * characters, and a scope the repo allows (`commitScopes`: workspace folders, skills, changesets,
 * the repo-wide scopes and `commitMsg.scopes.extra`; no scope is fine). Messages git writes itself
 * (merges, reverts, fixups) pass; comment lines are git's.
 */
export function commitMsg(text: string, root?: string): HookOutcome {
  const scopes = root === undefined ? undefined : commitScopes(root);
  const problems = messageProblems(text, scopes ? { scopes } : {});
  return problems.length === 0
    ? { lines: [], exitCode: 0 }
    : { lines: problems.map((p) => `refused: ${p}`), exitCode: 1 };
}
