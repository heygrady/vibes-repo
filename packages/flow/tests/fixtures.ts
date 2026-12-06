import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

/**
 * Copy a repo and its bare remote built once (per test file) by `build`, pointing the copy's
 * `origin` at the copied remote. Building a repo is a dozen git processes; copying is none.
 */
export function copied(template: { root: string; bare: string }): { root: string; bare: string } {
  const root = tempDir("vibes-flow-");
  const bare = tempDir("vibes-flow-remote-");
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
  const root = tempDir("vibes-flow-");
  const bare = tempDir("vibes-flow-remote-");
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

/**
 * A local-only repo on `main`: no remote at all, `vibes.json` `publish.remote: "none"`, two
 * workspaces (`@d/a`, `@d/b` at 0.1.0) and a tracked `notes.txt` (built fresh).
 */
export function buildLocalRepo(): string {
  const root = tempDir("vibes-flow-local-");
  sh(root, "init", "-q", "-b", "main");
  sh(root, "config", "user.email", "test@example.com");
  sh(root, "config", "user.name", "Test");
  write(
    root,
    "package.json",
    `{ "name": "demo", "private": true, "workspaces": ["packages/*"] }\n`,
  );
  const vibes = {
    kind: "library",
    visibility: "private",
    publish: { strategy: "tags", remote: "none", push: false, prs: false },
    environments: { local: {}, ci: {} },
  };
  write(root, "vibes.json", `${JSON.stringify(vibes, null, 2)}\n`);
  write(root, ".changeset/config.json", "{}\n");
  write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.1.0" }\n`);
  write(root, "packages/b/package.json", `{ "name": "@d/b", "version": "0.1.0" }\n`);
  write(root, "notes.txt", "notes\n");
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: init");
  return root;
}

/**
 * A local-only repo (no remote, so nothing in it names its own path) built once per test file by
 * `build`, handed to each test as its own copy.
 */
export function templatedLocal(build: () => string): (() => string) & { warm: () => void } {
  let template: string | undefined;
  const get = () => (template ??= build());
  return Object.assign(
    () => {
      const root = tempDir("vibes-flow-local-");
      cpSync(get(), root, { recursive: true });
      return root;
    },
    { warm: () => void get() },
  );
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
  /** `gh pr list --state open` prints these (JSON); default none. */
  readonly open?: readonly object[];
  /** `gh run list --commit` prints these (JSON); default none. */
  readonly runs?: readonly object[];
  /** `gh run list --branch main` prints these (JSON); default none. */
  readonly mainRuns?: readonly object[];
  /** `gh pr view <n>` prints this for PR <n> (until a merge of <n> answers MERGED). */
  readonly views?: Readonly<Record<number, object>>;
  /** `gh pr merge <n>` merges this branch instead of `merge.branch` (a version PR). */
  readonly branches?: Readonly<Record<number, string>>;
  /**
   * A required check on `main` (needs `merge`): the branch's `pr view` is `pr` at the bare
   * remote's head, its one check pending for the first `reads` looks at each new head, then green;
   * `pr merge` is refused while it is pending. `runs()` lists the heads CI ran on.
   */
  readonly required?: { readonly reads: number };
}

/** The one stub `gh` script (tests/bin/gh); each call of `stubGh` gives it its own answers. */
const GH_BIN = join(import.meta.dirname, "bin");

/**
 * A stub `gh` on PATH. `pr view` prints `pr` (JSON) and exits 0, or, when `pr` is undefined,
 * says "no pull requests found" and exits 1; `pr view <n>` prints `views[n]` when given, and a
 * merged answer once `pr merge <n>` merged it. `pr list` prints `merged` (or `open` for open
 * PRs), `run list` prints `runs` (`mainRuns` for `--branch main`). It logs its arguments. `set` changes an answer mid-test.
 */
export function stubGh(
  pr: object | undefined,
  more: GhStub = {},
): {
  env: NodeJS.ProcessEnv;
  calls: () => string[];
  body: () => string;
  set: (what: "runs" | "main-runs" | "open", value: readonly object[]) => void;
  runs: () => string[];
  /** The remote branch's head when `pr create` ran (the head the PR's first CI run starts on). */
  createdHead: () => string | undefined;
} {
  const dir = tempDir("vibes-flow-gh-");
  writeFileSync(join(dir, "gh.log"), "");
  if (pr !== undefined) writeFileSync(join(dir, "pr.json"), JSON.stringify(pr));
  writeFileSync(join(dir, "merged.json"), JSON.stringify(more.merged ?? []));
  if (more.merge) {
    writeFileSync(join(dir, "merge-bare"), more.merge.bare);
    writeFileSync(join(dir, "merge-branch"), more.merge.branch);
  }
  const set = (what: "runs" | "main-runs" | "open", value: readonly object[]) =>
    writeFileSync(join(dir, `${what}.json`), JSON.stringify(value));
  if (more.open) set("open", more.open);
  if (more.runs) set("runs", more.runs);
  if (more.mainRuns) set("main-runs", more.mainRuns);
  for (const [n, view] of Object.entries(more.views ?? {}))
    writeFileSync(join(dir, `view-${n}.json`), JSON.stringify(view));
  for (const [n, branch] of Object.entries(more.branches ?? {}))
    writeFileSync(join(dir, `merge-branch-${n}`), branch);
  if (more.required && pr !== undefined) {
    const check = { name: "check-test", status: "__STATUS__", conclusion: "SUCCESS" };
    writeFileSync(
      join(dir, "required.json"),
      JSON.stringify({ ...pr, headRefOid: "__HEAD__", statusCheckRollup: [check] }),
    );
    writeFileSync(join(dir, "required-reads"), String(more.required.reads));
  }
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
    set,
    runs: () =>
      existsSync(join(dir, "runs-seen"))
        ? readFileSync(join(dir, "runs-seen"), "utf8").trim().split("\n")
        : [],
    createdHead: () =>
      existsSync(join(dir, "created-head"))
        ? readFileSync(join(dir, "created-head"), "utf8").trim()
        : undefined,
  };
}
