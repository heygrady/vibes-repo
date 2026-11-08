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

export interface GhStub {
  /** `gh pr list --state merged` prints these (JSON); default none. */
  readonly merged?: readonly object[];
  /** `gh pr merge` merges this branch into main on this bare remote, as GitHub would. */
  readonly merge?: { readonly branch: string; readonly bare: string };
  /** There is no PR until `gh pr create` runs; then `pr view` prints this. `body()` is what create was given. */
  readonly created?: object;
}

/**
 * A stub `gh` on PATH. `pr view` prints `pr` (JSON) and exits 0, or, when `pr` is undefined,
 * says "no pull requests found" and exits 1. `pr list` prints `merged`. It logs its arguments.
 */
export function stubGh(
  pr: object | undefined,
  more: GhStub = {},
): { env: NodeJS.ProcessEnv; calls: () => string[]; body: () => string } {
  const bin = mkdtempSync(join(tmpdir(), "vibes-flow-gh-"));
  const log = join(bin, "gh.log");
  writeFileSync(log, "");
  const view =
    pr === undefined
      ? `echo 'no pull requests found for branch "x"' >&2; exit 1`
      : `echo '${JSON.stringify(pr)}'; exit 0`;
  const merge = more.merge
    ? `d=$(mktemp -d); git clone -q "${more.merge.bare}" "$d" && cd "$d" && git -c user.email=t@e -c user.name=T merge -q --no-ff "origin/${more.merge.branch}" -m "Merge pull request" && git push -q origin HEAD:main; exit 0`
    : "exit 1";
  if (more.created) writeFileSync(join(bin, "created.json"), JSON.stringify(more.created));
  const create = more.created
    ? `prev=""; for a in "$@"; do [ "$prev" = "--body-file" ] && cp "$a" "${bin}/body.md"; prev="$a"; done; cp "${bin}/created.json" "${bin}/state.json"; echo "https://github.com/o/r/pull/${(more.created as { number?: number }).number ?? 1}"; exit 0`
    : "exit 1";
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\necho "$*" >> "${log}"\ncase "$1 $2" in\n  "pr view") if [ -f "${bin}/state.json" ]; then cat "${bin}/state.json"; exit 0; fi; ${view};;\n  "pr create") ${create};;\n  "pr list") echo '${JSON.stringify(more.merged ?? [])}'; exit 0;;\n  "pr merge") ${merge};;\nesac\nexit 1\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  return {
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, VIBES_HOOKS: "off" },
    calls: () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean),
    body: () => readFileSync(join(bin, "body.md"), "utf8"),
  };
}
