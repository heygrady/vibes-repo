import type { HookOutcome } from "./hooks.ts";

const ZERO = /^0+$/;

/**
 * Refuse a push whose remote ref is `refs/heads/<protected>`, deletes included. `stdin` is what git
 * feeds a pre-push hook: `<local ref> <local sha> <remote ref> <remote sha>` per line. Tags and
 * other branches pass; with no protected branches configured nothing is checked.
 */
export function prePush(stdin: string, protectedBranches: readonly string[]): HookOutcome {
  if (protectedBranches.length === 0) return { lines: [], exitCode: 0 };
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
