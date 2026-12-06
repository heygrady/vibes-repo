import { RefusalError } from "../errors.ts";
import { repoRoot, withGitMemo } from "../git.ts";

/**
 * Run a command body at the repo root. Not in a repo is a failure; a refusal prints its rule and
 * fix, one line each, and exits 1. A usage error (AggregateError) goes on to the entry, exit 2.
 */
export function run(body: (root: string) => void): void {
  const root = repoRoot(process.cwd());
  if (!root) {
    console.error("vibes-flow: not in a git repository");
    process.exitCode = 1;
    return;
  }
  try {
    withGitMemo(() => body(root));
  } catch (error) {
    if (!(error instanceof RefusalError)) throw error;
    for (const line of error.message.split("\n")) console.error(`vibes-flow: ${line}`);
    process.exitCode = 1;
  }
}
