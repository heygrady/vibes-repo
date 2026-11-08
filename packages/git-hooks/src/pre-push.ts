import { DEFAULT_PROTECTED } from "./config.ts";
import type { HookOutcome } from "./hooks.ts";

const ZERO = /^0+$/;

/**
 * Refuse a push whose remote ref is `refs/heads/<protected>`, deletes included. `stdin` is what git
 * feeds a pre-push hook: `<local ref> <local sha> <remote ref> <remote sha>` per line. Tags and
 * other branches pass. An empty list is the repo's opt-out (`"protectedBranches": []`): nothing is
 * refused, and a push to the default branch says so once.
 */
export function prePush(stdin: string, protectedBranches: readonly string[]): HookOutcome {
  if (protectedBranches.length === 0) {
    const pushesDefault = stdin
      .split("\n")
      .some((l) => DEFAULT_PROTECTED.some((b) => l.trim().split(/\s+/)[2] === `refs/heads/${b}`));
    return {
      lines: pushesDefault
        ? [
            'note: pushing to main unguarded; vibes-hooks.json has "protectedBranches": [] (opted out)',
          ]
        : [],
      exitCode: 0,
    };
  }
  const lines: string[] = [];
  for (const line of stdin.split("\n")) {
    const [, localSha = "", remoteRef = ""] = line.trim().split(/\s+/);
    const name = remoteRef.replace(/^refs\/heads\//, "");
    if (name === remoteRef || !protectedBranches.includes(name)) continue;
    const verb = ZERO.test(localSha) ? "delete" : "push to";
    lines.push(
      `refused: no ${verb} ${name}; it changes only by merged PR. Push your feature branch and open or merge the PR with gh (gh pr create / gh pr merge). VIBES_HOOKS=off skips this.`,
    );
  }
  return { lines, exitCode: lines.length > 0 ? 1 : 0 };
}
