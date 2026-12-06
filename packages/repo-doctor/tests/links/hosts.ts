import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { link } from "../../src/links/index.ts";
import { repo, ROOT_PACKAGE, ROOT_PYPROJECT } from "../fixtures.ts";
import { tempDir } from "../temp.ts";

/** Host repos and a consumer for the link and pin tests: real git, tiny trees. */

export function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=T", ...args], {
    cwd,
    stdio: "ignore",
  });
}

// Building a repo is a handful of git processes; these tests make dozens. Each kind is built once
// per test file and every test gets its own copy (a copy is no processes).
const templates = new Map<string, string>();

/** A copy of the repo `build` makes, built once per `key` in this test file. */
function copyOf(key: string, build: () => string): string {
  let template = templates.get(key);
  if (template === undefined) {
    template = build();
    templates.set(key, template);
  }
  const root = tempDir("repo-doctor-copy-");
  cpSync(template, root, { recursive: true });
  return root;
}

/** `git init -b main` for `root`, from one initialised folder built once (no process per call). */
function gitInit(root: string): void {
  const template = copyOf("init", () => {
    const empty = tempDir("repo-doctor-init-");
    git(empty, "init", "-q", "-b", "main");
    return empty;
  });
  cpSync(join(template, ".git"), join(root, ".git"), { recursive: true });
}

/** A host repo with a TS and a Python package, committed, tagged at 0.2.0, optionally with a remote. */
export function host(options: { remote?: string; publishes?: boolean } = {}): string {
  const root = copyOf(`host:${options.publishes}`, () => buildHost(options.publishes));
  if (options.remote) git(root, "remote", "add", "origin", options.remote);
  return root;
}

function buildHost(publishes: boolean | undefined): string {
  const options = { publishes };
  const root = repo({
    "packages/rig-ts/package.json": JSON.stringify({
      name: "@heygrady/rig-ts",
      version: "0.2.0",
      ...(options.publishes === false
        ? { private: true }
        : { publishConfig: { registry: "https://npm.pkg.github.com" } }),
    }),
    "packages/rig-core/pyproject.toml": '[project]\nname = "rig-core"\nversion = "0.2.0"\n',
  });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "init");
  git(root, "tag", "-a", "rig-core@0.1.0", "-m", "x");
  git(root, "tag", "-a", "rig-core@0.2.0", "-m", "x");
  git(root, "tag", "-a", "rig-ts@0.2.0", "-m", "x");
  return root;
}

/** A consumer whose member alpha declares rig-core (`declares: false` leaves it out). */
export function consumer(
  options: { declares?: boolean; files?: Record<string, string> } = {},
): string {
  const deps = options.declares === false ? "[]" : '["rig-core"]';
  const root = repo({
    "package.json": ROOT_PACKAGE,
    "pyproject.toml": ROOT_PYPROJECT,
    "packages/alpha/pyproject.toml": `[project]\nname = "alpha"\ndependencies = ${deps}\n`,
    ...options.files,
  });
  gitInit(root);
  return root;
}

export const ALPHA = "packages/alpha/pyproject.toml";

export const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");
export const pkg = (root: string) =>
  JSON.parse(read(root, "package.json")) as {
    resolutions?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

export const REMOTE = "https://github.com/heygrady/rig.git";

const py = (name: string, version: string, deps: string[] = []) =>
  `[project]\nname = "${name}"\nversion = "${version}"\ndependencies = ${JSON.stringify(deps)}\n${
    deps.length > 0
      ? `\n[tool.uv.sources]\n${deps.map((d) => `${d} = { workspace = true }`).join("\n")}\n`
      : ""
  }`;

/**
 * A host whose rig-core depends on its workspace sibling match-core, plus an unrelated `lone`.
 * One commit tagged match-core@0.1.0, rig-core@0.1.0 and lone@0.1.0; a second one moves
 * match-core to 0.2.0 (and, with `other`, adds other-core on match-core), tagged there.
 */
export function setHost(options: { other?: boolean } = {}): string {
  const root = copyOf(`set:${options.other}`, () => buildSetHost(options));
  git(root, "remote", "add", "origin", REMOTE);
  return root;
}

function buildSetHost(options: { other?: boolean }): string {
  const root = repo({
    "packages/match-core/pyproject.toml": py("match-core", "0.1.0"),
    "packages/rig-core/pyproject.toml": py("rig-core", "0.1.0", ["match-core"]),
    "packages/lone/pyproject.toml": py("lone", "0.1.0"),
  });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "one");
  for (const t of ["match-core@0.1.0", "rig-core@0.1.0", "lone@0.1.0"])
    git(root, "tag", "-a", t, "-m", "x");
  writeFileSync(join(root, "packages/match-core/pyproject.toml"), py("match-core", "0.2.0"));
  if (options.other) {
    mkdirSync(join(root, "packages/other-core"));
    writeFileSync(
      join(root, "packages/other-core/pyproject.toml"),
      py("other-core", "0.1.0", ["match-core"]),
    );
  }
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "two");
  git(root, "tag", "-a", "match-core@0.2.0", "-m", "x");
  if (options.other) git(root, "tag", "-a", "other-core@0.1.0", "-m", "x");
  return root;
}

/** A consumer whose member alpha links each of `names` from `from`'s packages/. */
export function setConsumer(from: string, names: readonly string[]): string {
  const root = repo({
    "package.json": ROOT_PACKAGE,
    "pyproject.toml": ROOT_PYPROJECT,
    [ALPHA]: `[project]\nname = "alpha"\ndependencies = ${JSON.stringify(names)}\n`,
  });
  gitInit(root);
  for (const n of names) link(root, join(from, "packages", n));
  return root;
}

/** The `[tool.uv.sources]` line alpha has for `name` once pinned at `tag` from the set host. */
export const pinnedAt = (name: string, tag: string) =>
  `${name} = { git = "${REMOTE}", tag = "${tag}", subdirectory = "packages/${name}" }`;
