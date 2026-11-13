import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Open the PR for `branch` with this title and body (a file, so no shell quoting). Returns its URL. */
export function createPr(
  root: string,
  branch: string,
  title: string,
  body: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const dir = mkdtempSync(join(tmpdir(), "vibes-flow-pr-"));
  let done;
  try {
    const file = join(dir, "body.md");
    writeFileSync(file, body);
    done = spawnSync(
      "gh",
      ["pr", "create", "--head", branch, "--title", title, "--body-file", file],
      { cwd: root, encoding: "utf8", env },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (done.status !== 0)
    throw new Error(
      `gh pr create failed: ${(done.stderr || done.stdout || done.error?.message || "").trim()}`,
    );
  return done.stdout.trim().split("\n").pop() ?? "";
}
