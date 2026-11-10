import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

/**
 * Copy a repo and its bare remote built once (per test file) by `build`, pointing the copy's
 * `origin` at the copied remote. Building a repo is a dozen git processes; copying is none.
 */
export function copied(template: { root: string; bare: string }): { root: string; bare: string } {
  const root = mkdtempSync(join(tmpdir(), "vibes-flow-"));
  const bare = mkdtempSync(join(tmpdir(), "vibes-flow-remote-"));
  cpSync(template.root, root, { recursive: true });
  cpSync(template.bare, bare, { recursive: true });
  const config = join(root, ".git/config");
  writeFileSync(config, readFileSync(config, "utf8").replaceAll(template.bare, bare));
  return { root, bare };
}

/**
 * Build a template once per test file and hand each test its own copy. `warm` builds it ahead
 * (call it in `beforeAll`), so the build is the file's setup, not its first test's.
 */
export function templated(
  build: () => { root: string; bare: string },
): (() => { root: string; bare: string }) & { warm: () => void } {
  let template: { root: string; bare: string } | undefined;
  const get = () => (template ??= build());
  return Object.assign(() => copied(get()), { warm: () => void get() });
}

/** A repo on `main` with one commit and a bare `origin` it has pushed to (built fresh). */
export function buildRepo(): { root: string; bare: string } {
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

/** A repo on `main` with one commit and a bare `origin` it has pushed to (a copy of a template). */
export const tempRepo = templated(buildRepo);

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
  /** The status checks `main` requires (`gh api .../rules/branches/main`); undefined: gh fails. */
  readonly required?: readonly string[];
  /** `gh pr merge --auto` fails with this message (auto-merge off for the repo). */
  readonly autoRefuse?: string;
}

/** The one stub `gh` script (tests/bin/gh); each call of `stubGh` gives it its own answers. */
const GH_BIN = join(import.meta.dirname, "bin");

/**
 * A stub `gh` on PATH. `pr view` prints `pr` (JSON) and exits 0, or, when `pr` is undefined,
 * says "no pull requests found" and exits 1. `pr list` prints `merged`. It logs its arguments.
 */
export function stubGh(
  pr: object | undefined,
  more: GhStub = {},
): {
  env: NodeJS.ProcessEnv;
  calls: () => string[];
  body: () => string;
  githubMerges: () => string;
} {
  const dir = mkdtempSync(join(tmpdir(), "vibes-flow-gh-"));
  writeFileSync(join(dir, "gh.log"), "");
  if (pr !== undefined) writeFileSync(join(dir, "pr.json"), JSON.stringify(pr));
  writeFileSync(join(dir, "merged.json"), JSON.stringify(more.merged ?? []));
  if (more.merge) {
    writeFileSync(join(dir, "merge-bare"), more.merge.bare);
    writeFileSync(join(dir, "merge-branch"), more.merge.branch);
  }
  if (more.required)
    writeFileSync(
      join(dir, "rules.json"),
      JSON.stringify([
        { type: "deletion" },
        {
          type: "required_status_checks",
          parameters: { required_status_checks: more.required.map((context) => ({ context })) },
        },
      ]),
    );
  if (more.autoRefuse) writeFileSync(join(dir, "auto-refuse"), more.autoRefuse);
  if (more.created) {
    writeFileSync(join(dir, "created.json"), JSON.stringify(more.created));
    writeFileSync(
      join(dir, "created-number"),
      String((more.created as { number?: number }).number ?? 1),
    );
  }
  return {
    env: {
      ...process.env,
      PATH: `${GH_BIN}:${process.env.PATH}`,
      GH_STUB_DIR: dir,
      VIBES_HOOKS: "off",
    },
    calls: () => readFileSync(join(dir, "gh.log"), "utf8").trim().split("\n").filter(Boolean),
    body: () => readFileSync(join(dir, "body.md"), "utf8"),
    // GitHub merges on green: the merge commit lands on the bare's main, the branch is deleted
    // (delete-on-merge), and `pr view` answers MERGED with the commit. Returns the merge commit.
    githubMerges: () => {
      const { bare, branch } = more.merge!;
      const g = (...args: string[]) =>
        execFileSync(
          "git",
          ["--git-dir", bare, "-c", "user.email=t@e", "-c", "user.name=T", ...args],
          {
            encoding: "utf8",
          },
        ).trim();
      const tree = g("merge-tree", "--write-tree", "main", branch);
      const oid = g("commit-tree", tree, "-p", "main", "-p", branch, "-m", "Merge pull request");
      g("update-ref", "refs/heads/main", oid);
      const head = g("rev-parse", branch);
      g("update-ref", "-d", `refs/heads/${branch}`);
      const view = JSON.parse(
        readFileSync(
          join(dir, existsSync(join(dir, "state.json")) ? "state.json" : "pr.json"),
          "utf8",
        ),
      ) as object;
      writeFileSync(
        join(dir, "state.json"),
        JSON.stringify({ ...view, state: "MERGED", headRefOid: head, mergeCommit: { oid } }),
      );
      return oid;
    },
  };
}
