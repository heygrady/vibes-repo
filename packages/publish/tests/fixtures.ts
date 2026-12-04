import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tempDir } from "./temp.ts";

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

export function read(root: string, path: string): string {
  return readFileSync(join(root, path), "utf8");
}

/** Write a file and commit it with this message. */
export function commit(root: string, path: string, text: string, message: string): string {
  write(root, path, text);
  sh(root, "add", path);
  sh(root, "commit", "-q", "-m", message);
  return sh(root, "rev-parse", "HEAD");
}

export const NODE_MANIFEST = `{\n  "name": "@demo/web",\n  "version": "0.0.0",\n  "private": true\n}\n`;
export const PY_MANIFEST = `[project]\nname = "store"\nversion = "0.0.0"\n\n[tool.x]\nversion = "9"\n`;

function buildRepo(): string {
  const root = tempDir("vibes-publish-");
  sh(root, "init", "-q", "-b", "main");
  sh(root, "config", "user.email", "test@example.com");
  sh(root, "config", "user.name", "Test");
  write(root, "package.json", `{ "name": "demo", "private": true }\n`);
  write(root, ".changeset/config.json", "{}\n");
  write(root, ".changeset/README.md", "# changesets\n");
  write(root, "packages/web/package.json", NODE_MANIFEST);
  write(root, "packages/store/pyproject.toml", PY_MANIFEST);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: init");
  return root;
}

function buildRemoteRepo(): { root: string; bare: string } {
  const root = buildRepo();
  const bare = tempDir("vibes-publish-remote-");
  sh(bare, "init", "-q", "--bare", "-b", "main");
  sh(root, "remote", "add", "origin", bare);
  sh(root, "push", "-q", "origin", "main");
  return { root, bare };
}

// Building a repo is a handful of git processes, and spawns are slow when many workers run at
// once: build each template once per test file and copy it per test.
let template: string | undefined;
let remoteTemplate: { root: string; bare: string } | undefined;

/**
 * A repo opted in to changesets with two packages at 0.0.0: `packages/web` (node, `@demo/web`)
 * and `packages/store` (a uv member, `store`), created in one `chore: init` commit (a copy of a
 * template built once per test file).
 */
export function tempRepo(): string {
  template ??= buildRepo();
  const root = tempDir("vibes-publish-");
  cpSync(template, root, { recursive: true });
  return root;
}

/** `tempRepo`, with a bare `origin` it has pushed `main` to (copies of a template). */
export function remoteRepo(): { root: string; bare: string } {
  remoteTemplate ??= buildRemoteRepo();
  const root = tempDir("vibes-publish-");
  const bare = tempDir("vibes-publish-remote-");
  cpSync(remoteTemplate.root, root, { recursive: true });
  cpSync(remoteTemplate.bare, bare, { recursive: true });
  const config = join(root, ".git/config");
  writeFileSync(config, readFileSync(config, "utf8").replaceAll(remoteTemplate.bare, bare));
  return { root, bare };
}

export interface GhStub {
  /** The workflow run id `gh run list` prints (default 42). */
  readonly run?: string;
  /** The exit code of `gh run watch` (default 0). */
  readonly watchExit?: string;
  /** `gh pr merge` merges this branch (default: its argument) into main on this bare remote. */
  readonly merge?: { readonly bare: string; readonly branch?: string };
  /** What `gh pr list` prints (default nothing: no PR open). */
  readonly prList?: string;
  /** Tags that already have a GitHub Release (`gh release view <tag>` succeeds for them). */
  readonly releases?: readonly string[];
}

const GH_BIN = join(import.meta.dirname, "bin");

/**
 * A stub `gh` on PATH: the one script in tests/bin/gh, with this test's answers in its own
 * folder. `vars` is the environment to hand the code under test; `calls()` the logged arguments.
 */
export function stubGh(more: GhStub = {}): {
  vars: Record<string, string | undefined>;
  calls: () => string[];
} {
  const dir = tempDir("vibes-publish-gh-");
  writeFileSync(join(dir, "gh.log"), "");
  if (more.run) writeFileSync(join(dir, "run"), more.run);
  if (more.watchExit) writeFileSync(join(dir, "watch-exit"), more.watchExit);
  if (more.prList) writeFileSync(join(dir, "pr-list"), more.prList);
  if (more.releases) writeFileSync(join(dir, "releases"), `${more.releases.join("\n")}\n`);
  if (more.merge) {
    writeFileSync(join(dir, "merge-bare"), more.merge.bare);
    if (more.merge.branch) writeFileSync(join(dir, "merge-branch"), more.merge.branch);
  }
  const vars: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${GH_BIN}:${process.env.PATH}`,
    GH_STUB_DIR: dir,
    VIBES_HOOKS: "off",
  };
  delete vars.CI;
  delete vars.GITHUB_ACTIONS;
  delete vars.VIBES_ENV;
  return {
    vars,
    calls: () => readFileSync(join(dir, "gh.log"), "utf8").trim().split("\n").filter(Boolean),
  };
}
