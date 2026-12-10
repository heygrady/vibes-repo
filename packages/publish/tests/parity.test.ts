import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { applyVersions, describePlans, planVersions } from "../src/index.ts";
import { read, write } from "./fixtures.ts";
import { tempDir } from "./temp.ts";

/**
 * Parity with the versions and CHANGELOGs `vibes-publish` made while the post-commit hook kept a
 * changeset per package (ADR 0003). The golden file was recorded from that code, before the kept
 * files were dropped; any change to it is a change in what a release says. The fixture covers
 * both languages, 0.x and 0.0.0, a 1.x breaking change, a content package's docs, cascades in
 * both languages, kept files committed by the old hook, hand-written overrides in the flat folder
 * and in `python/` (a branch in flight), and lenient headers from before the strict parser.
 */
const DATE = "2026-01-02T03:04:05Z";

function git(root: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      VIBES_HOOKS: "off",
      GIT_AUTHOR_DATE: DATE,
      GIT_COMMITTER_DATE: DATE,
    },
  }).trim();
}

function commit(root: string, files: Record<string, string>, message: string): string {
  for (const [path, text] of Object.entries(files)) write(root, path, text);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", message);
  return git(root, "rev-parse", "--short", "HEAD");
}

const node = (name: string, version: string, deps: Record<string, string> = {}, extra = "") =>
  `${JSON.stringify({ name, version, dependencies: deps }, null, 2).replace(/\n}$/, `${extra}\n}`)}\n`;
const py = (name: string, version: string, deps: string[] = []) =>
  `[project]\nname = "${name}"\nversion = "${version}"\ndependencies = [${deps.map((d) => `"${d}"`).join(", ")}]\n`;

/** What the old post-commit hook committed as a kept changeset (pending.ts, before ADR 0003). */
const kept = (name: string, bump: string, dir: string, since: string, lines: string[]) =>
  `---\n"${name}": ${bump}\n---\n\nCommits to ${dir} since ${since}, kept by vibes-publish:\n\n${lines.join("\n")}\n`;

function buildRepo(): string {
  const root = tempDir("vibes-publish-parity-");
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "user.name", "Test");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "config", "tag.gpgsign", "false");
  commit(
    root,
    {
      "package.json": `{ "name": "demo", "private": true, "workspaces": ["packages/*"] }\n`,
      ".changeset/config.json": "{}\n",
      ".changeset/README.md": "# changesets\n",
      "packages/core/package.json": node("@demo/core", "1.2.3"),
      "packages/web/package.json": node("@demo/web", "0.4.1", { "@demo/core": "workspace:*" }),
      "packages/app/package.json": node("@demo/app", "0.0.0", { "@demo/web": "workspace:^" }),
      "packages/skills/package.json": node(
        "@demo/skills",
        "0.3.0",
        {},
        `,\n  "vibes": { "kind": "skills" }`,
      ),
      "packages/store/pyproject.toml": py("store", "0.2.0"),
      "packages/client/pyproject.toml": py("client", "0.0.0", ["store>=0.2"]),
      "packages/quiet/pyproject.toml": py("quiet", "2.0.0"),
    },
    "chore: init",
  );
  for (const tag of ["core@1.2.3", "web@0.4.1", "skills@0.3.0", "store@0.2.0", "quiet@2.0.0"])
    git(root, "tag", "-a", tag, "-m", tag);
  return root;
}

function history(root: string): void {
  const a = commit(root, { "packages/core/a.ts": "a" }, "feat(core)!: drop the old api");
  const b = commit(
    root,
    { "packages/core/b.ts": "b" },
    "fix(core): b\n\nBREAKING CHANGE: b changes too",
  );
  commit(
    root,
    {
      ".changeset/core.md": kept("@demo/core", "major", "packages/core", "core@1.2.3", [
        `- fix(core): b (BREAKING CHANGE) (${b})`,
        `- feat(core)!: drop the old api (${a})`,
      ]),
    },
    "chore(core): update changeset",
  );
  const c = commit(root, { "packages/web/c.ts": "c" }, "fix(web): c");
  commit(
    root,
    {
      ".changeset/web.md": kept("@demo/web", "patch", "packages/web", "web@0.4.1", [
        `- fix(web): c (${c})`,
      ]),
    },
    "chore(web): update changeset",
  );
  // Lenient headers the strict parser would refuse today; they bumped when they went in.
  commit(root, { "packages/web/d.ts": "d" }, "feat:no space in web");
  commit(root, { "packages/web/e.ts": "e" }, "Perf(web): e");
  commit(root, { "packages/skills/s.md": "s" }, "docs(skills): s");
  commit(root, { "packages/skills/t.md": "t" }, "chore(skills): t");
  const f = commit(root, { "packages/store/f.py": "f" }, "feat(store): f");
  commit(
    root,
    {
      ".changeset/python/store.md": kept("store", "minor", "packages/store", "store@0.2.0", [
        `- feat(store): f (${f})`,
      ]),
    },
    "chore(store): update changeset",
  );
  commit(root, { "packages/store/g.py": "g" }, 'Revert "feat(store): g"\n\nThis reverts commit 1.');
  commit(root, { "packages/quiet/q.py": "q" }, "refactor(quiet): q");
  // A branch merged in: --no-merges skips the merge itself, its commits count.
  git(root, "checkout", "-q", "-b", "side");
  commit(root, { "packages/quiet/r.py": "r" }, "fix(quiet): r");
  git(root, "checkout", "-q", "main");
  git(root, "merge", "-q", "--no-ff", "-m", "Merge branch 'side'", "side");
  // Hand-written overrides: the flat folder (a python package) and python/ (in flight).
  commit(
    root,
    {
      ".changeset/store-one.md": "---\nstore: major\n---\n\nStore goes to 1.0.0.\n",
      ".changeset/python/client-note.md": '---\n"client": patch\n---\n\nClient release note.\n',
      ".changeset/skills-note.md":
        '---\n"@demo/skills": minor\n"@demo/web": patch\n---\n\nShared note.\n',
    },
    "docs: add release notes",
  );
}

/** A changelog entry's short sha: it follows the committer's identity, which the hooks' env may set. */
const shortShas = (text: string) => text.replace(/\(([0-9a-f]{7,12})\)/g, "(<sha>)");

/** The plan, every file under the packages and .changeset after the version step, the tags. */
function snapshot(root: string, tag: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  const plan = planVersions(root);
  out.status = describePlans(plan);
  out.version = applyVersions(root, plan, { date: "2026-01-02", tag })
    .map((l) => l.replace(/^\w+ /, "<sha> "))
    .join("\n");
  for (const dir of ["packages/core", "packages/web", "packages/app", "packages/skills"])
    for (const f of ["package.json", "CHANGELOG.md"])
      if (existsSync(join(root, dir, f))) out[`${dir}/${f}`] = shortShas(read(root, `${dir}/${f}`));
  for (const dir of ["packages/store", "packages/client", "packages/quiet"])
    for (const f of ["pyproject.toml", "CHANGELOG.md"])
      if (existsSync(join(root, dir, f))) out[`${dir}/${f}`] = shortShas(read(root, `${dir}/${f}`));
  out[".changeset"] = readdirSync(join(root, ".changeset"), { recursive: true, encoding: "utf8" })
    .toSorted()
    .join("\n");
  out.tags = git(root, "tag", "--list");
  out.log = git(root, "log", "--format=%s", "-12");
  return out;
}

// Both tests start from the same ~25-commit history (fixed dates; the shas still follow the
// committer identity, so the snapshot hides them): build it
// once and give each test a copy.
let built: string | undefined;
function historyRepo(): string {
  if (built === undefined) {
    built = buildRepo();
    history(built);
  }
  const root = tempDir("vibes-publish-parity-");
  cpSync(built, root, { recursive: true });
  return root;
}

describe("parity with the kept-changeset release (ADR 0003)", () => {
  it("versions TS and Python packages as before: the version step (tags)", async () => {
    const root = historyRepo();
    await expect(`${JSON.stringify(snapshot(root, true), null, 2)}\n`).toMatchFileSnapshot(
      "./parity/version.golden.json",
    );
  });

  it("versions TS and Python packages as before: the version PR (ci, no tags)", async () => {
    const root = historyRepo();
    await expect(`${JSON.stringify(snapshot(root, false), null, 2)}\n`).toMatchFileSnapshot(
      "./parity/ci.golden.json",
    );
  });
});
