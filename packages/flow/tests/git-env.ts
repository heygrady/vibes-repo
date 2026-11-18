/**
 * Tests that run git must never inherit the caller's git environment: the commit hook exports
 * `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` and friends, and with those set a "temp repo"
 * command acts on the real repository (it once rewrote its config and created branches).
 * Importing this file (`temp.ts` does) removes every `GIT_*` variable from the test process, so
 * each git call finds its repo from its `cwd` alone.
 */
export function scrubGitEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  const removed = Object.keys(env).filter((k) => k.startsWith("GIT_"));
  for (const k of removed) delete env[k];
  return removed;
}

scrubGitEnv();
