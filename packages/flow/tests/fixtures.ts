import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export function sh(root: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, VIBES_HOOKS: "off" },
  }).trim();
}

export function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** A repo on `main` with one commit and a bare `origin` it has pushed to. */
export function tempRepo(): { root: string; bare: string } {
  const root = mkdtempSync(join(tmpdir(), "vibes-flow-"));
  const bare = mkdtempSync(join(tmpdir(), "vibes-flow-remote-"));
  sh(bare, "init", "-q", "--bare", "-b", "main");
  sh(root, "init", "-q", "-b", "main");
  sh(root, "config", "user.email", "test@example.com");
  sh(root, "config", "user.name", "Test");
  write(root, "package.json", `{ "name": "demo", "private": true }\n`);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: init");
  sh(root, "remote", "add", "origin", bare);
  sh(root, "push", "-q", "origin", "main");
  return { root, bare };
}

export function commit(root: string, path: string, text: string, message: string): void {
  write(root, path, text);
  sh(root, "add", path);
  sh(root, "commit", "-q", "-m", message);
}

/**
 * A stub `gh` on PATH. `pr view` prints `pr` (JSON) and exits 0, or, when `pr` is undefined,
 * says "no pull requests found" and exits 1. It logs its arguments.
 */
export function stubGh(pr: object | undefined): { env: NodeJS.ProcessEnv; calls: () => string[] } {
  const bin = mkdtempSync(join(tmpdir(), "vibes-flow-gh-"));
  const log = join(bin, "gh.log");
  writeFileSync(log, "");
  const view =
    pr === undefined
      ? `echo 'no pull requests found for branch "x"' >&2; exit 1`
      : `echo '${JSON.stringify(pr)}'; exit 0`;
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\necho "$*" >> "${log}"\ncase "$1 $2" in\n  "pr view") ${view};;\nesac\nexit 1\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  return {
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, VIBES_HOOKS: "off" },
    calls: () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean),
  };
}
