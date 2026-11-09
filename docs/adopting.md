# Adopting vibes-repo

How a repo becomes a customer. vibes-repo lives at `~/projects/vibes-repo`. A new repo starts
from the template (next section) and is on the standard from its first commit; an existing repo
follows steps 1-4.

## Start a new repo

New repos start from **text-geometry** (`~/projects/_fun/text-geometry`), the repo template
vibes-repo owns (owner, 2026-11-06: "You own text-geometry as your repo template"), and are on
the standard from their first commit. The `repo-create` skill
([skills/repo-create/SKILL.md](../skills/repo-create/SKILL.md)) has the command
(`yarn pkg-doctor new-repo`) and the steps after it, ending with a Customers row below.

## 1. Link the skills

Link the core skills ([skills/README.md](../skills/README.md) is the catalog; optional skills are
not linked). From the repo root:

```sh
mkdir -p .agents/skills
for s in work-loop commit-everything board-upkeep code-organization split-file toolchain \
  package-doctor package-create test-doctor test-tiers publish cross-repo cli-feature agents-doctor \
  disk-upkeep local-upkeep archive-upkeep gh-repo; do
  ln -s ../../../vibes-repo/skills/$s .agents/skills/$s
done
[ -e .claude/skills ] || { mkdir -p .claude && ln -s ../.agents/skills .claude/skills; }
```

`AGENTS.md` and `.agents/skills/` are the shared conventions most coding agents read; `CLAUDE.md`
(`@AGENTS.md`) and `.claude/skills` point Claude Code at the same files. Claude Code is the
mainline; other agents (Codex, agy) use these files as they are, with no adapters.
Repo-only skills sit next to the links as real folders. Commit the links: worktrees and other
clones get them, and on a machine without vibes-repo they dangle harmlessly. They are
**relative** (`../../../vibes-repo/...`), so they resolve for any repo or worktree that sits
next to vibes-repo, on any machine and for any collaborator, not only under `/Users/heygrady`.
A repo that keeps ADRs also links the optional `record-decision`. A change to a skill
in vibes-repo reaches every customer at once (this is the skills version of `yarn link`).

## 1a. Link the packages

```sh
for p in vibes-config code-rules pkg-doctor git-hooks publish; do
  yarn link -r --private ../vibes-repo/packages/$p   # then "@heygrady/<p>": "*" in devDependencies
done
yarn vibes-hooks install
```

Link every package you use **and the ones it depends on**: `git-hooks` depends on `publish`, so
linking `git-hooks` alone fails with `Workspace not found (@heygrady/publish@workspace:*)`. The
linked package's own `workspace:*` dependency resolves through your `resolutions` entry for the
other package, so each needs both its `portal:` resolution (`yarn link` writes it) and a `"*"`
devDependency. `code-rules` and `vibes-config` stand alone; `pkg-doctor` needs `code-rules` and
`vibes-config`; `publish` needs `vibes-config`; `git-hooks` needs `publish`. `-r` writes a
relative `portal:../vibes-repo/...`, for the same reason the skill links are relative.
`yarn vibes-hooks install` in a worktree sets the hooks for that worktree only. A repo that
had other hooks (`vp config --hooks`, husky) drops their install script first, or the next
`yarn` points `core.hooksPath` back at them.

**A repo in GitHub mode** (collaborators, CI) cannot keep these links on `main`: a runner and a
collaborator without the clone cannot resolve them (cross-repo skill). It adopts on a branch,
and the branch merges once vibes-repo's tools are published to GitHub Packages and pinned
(`yarn pkg-doctor pin <name>`); each collaborator needs read access to vibes-repo and a
`read:packages` token (work-loop `references/github-mode.md`, Access for collaborators). Then write the
root `vibes.json` (toolchain skill, `references/vibes-config.md`). Python
packages, when one is shared, use a uv path source (toolchain skill, Sharing across repos).
These are the standing links; other repos' packages follow the `cross-repo` skill (linked while
developing, published once stable), and the `.yarnrc.yml` `npmScopes` block for `@heygrady`
comes from the template (toolchain `references/sharing.md`).

**Adopting the PR ceremony** (a GitHub-mode repo, or any repo that wants `main` by PR only) takes
these in one pass; each has its home in the skills:

- `vibes-flow` linked or pinned (it runs branch, commit, finish and the release ceremony), and
  `vibes.json` `publish.prs`;
- `vibes-hooks.json` `protectedBranches` and the pre-push hook (`yarn vibes-hooks install`);
- CI (toolchain `references/commands.md`, The CI contract) and the `main` ruleset
  (`pkg-doctor gh protect`, `gh-repo` skill);
- `.yarnrc.yml` with the `npmScopes.heygrady` block and `npmPreapprovedPackages: ["@heygrady/*"]`
  before the first pin (cross-repo skill, Pinning traps);
- `docs/storage.md`, since `pkg-doctor storage` errors without it (`disk-upkeep` skill).

Versions (opt in): copy `.changeset/config.json` and `.changeset/README.md` from vibes-repo,
then `yarn vibes-publish changeset` once to write the changesets for the commits so far. From
then on post-commit keeps them (toolchain skill, Versions; `publish` skill).

## 2. Shape AGENTS.md

Use the `agents-doctor` skill: it holds the policy (what the root `AGENTS.md` says and in which
order, nested files, `CLAUDE.md` as `@AGENTS.md`, the line budget) and the template. Rename any
root script that is off the command contract (toolchain skill, `references/commands.md`) in the
same pass, everywhere it is named.

## 3. Devnotes

`.devnotes/` per `skills/work-loop/references/devnotes.md`. An existing system is moved onto it as a repo job
(see "Moving an old layout" there); the repo's `README.md` adds specifics only.

## 4. Register

Add a row below and a log line in vibes-repo.

## Legacy repos (loose mode)

A repo with years of debt (hundreds of files over 500 lines, deep imports, folders with no
manifest) cannot pass strict mode, and should not wait for the splits to start the normal work
loop. Loose mode polices new work and counts the old, with the same tools and the same
workflow; there is no mode flag. Use it when the strict findings run to dozens and fixing them
is weeks of repo jobs; a repo with a handful fixes them, or exempts one file with a reason
(`sizeExemptions`).

**Set up** (one repo job, on a quiet tree; tecmo's plan is the worked example:
`.devnotes/projects/03-legacy-mode/README.md` in vibes-repo):

1. Steps 1-3 above as usual: skills, AGENTS.md, devnotes (an existing devnotes layout is moved onto
   the standard, not declared; loose mode is for code debt, not workflow).
2. Decide the **boundaries**: what the repo keeps on purpose (a convention, a deliberate
   exception) becomes an `off` entry in `code-rules.json` or `pkg-doctor.json`, each with a
   `reason` and a `ticket`: `{ "rule": "deno-only", "kind": "deno", "reason": "...", "ticket":
   "..." }`. Debt is not `off`; it goes in the baseline. Fix what is mechanical first
   (`pkg-doctor fix` for registration).
3. **Baseline:** `code-rules baseline --init --ticket <onboarding ticket>` and
   `pkg-doctor baseline --init` write `code-rules.baseline.json` and `pkg-doctor.baseline.json`;
   commit them. Both checks now pass, with the debt on one line:
   `code rules: ok; legacy: 2,109 baselined in 1,373 files`.
4. **Wire the checks.** With Yarn, the usual `check:rules` and `check:packages`. A legacy
   Deno-first repo (a root `deno.json`, `deno task`s, Deno-only members) is not a supported
   layout: it **migrates** to Vite+, then Yarn, then uv (toolchain skill, A legacy Deno-first
   repo), keeping Deno only in a package that needs WebGPU or another web API Node lacks. Until
   it has, loose mode still reads its `deno.json` files (`deno-only` warns per member, never
   fails), the checks run by path (`node ~/projects/vibes-repo/packages/code-rules/src/cli.ts`
   in a deno task), and `vibes-hooks install --runner node` runs the gates in
   `vibes-hooks.json` (`code-rules --staged` among them; git-hooks docs). The migration is the
   repo's own ticket.
5. **Lint baseline**, when `vp lint` has findings `--fix` cannot fix (below).
6. File the boundary tickets: one per area that needs splitting, archiving or deleting, broad
   ones parked with a reopen condition ("the next feature there"), the worst live file open.

**How it shrinks.** Every check fails a baselined file that grows, any new file over the line,
and any new deep import, even in an old file; a file may only shrink. When the summary says the
baseline can tighten (`3 fixed, 2 shrank; run "code-rules baseline"`), run `code-rules baseline`
and `pkg-doctor baseline` at the finish and commit the smaller file: it lowers line counts to
today's, drops what was fixed, never adds, and the `ceiling` follows the total down. An `off`
whose ticket closes warns until the rule is turned back on. When the baseline is empty, delete
it: the repo is strict.

**The lint baseline.** oxlint has no baseline file, so loose mode for `vp lint` is a pattern,
not a tool: `vp-lint.baseline.json` at the root, a list of oxlint overrides that turn each
finding's rule off for the files that have it, loaded last in `lint.overrides`:

```ts
import lintBaseline from "./vp-lint.baseline.json" with { type: "json" };
// lint: { ..., overrides: [{ files: ["**/*.test.ts"], plugins: ["vitest"] }, ...lintBaseline] },
```

Write it from a run with the baseline empty (`echo '[]' > vp-lint.baseline.json`), after
`vp lint --fix`:

```sh
yarn vp lint -f json > .local/scratch/lint.json
node -e '
const fs = require("node:fs");
const pairs = {};
for (const d of JSON.parse(fs.readFileSync(process.argv[1], "utf8")).diagnostics) {
  const [, plugin, name] = /^([\w-]+)\((.+)\)$/.exec(d.code ?? "") ?? [];
  if (!plugin || /^TS\d+$/.test(name)) continue; // type errors are fixed, not baselined
  const rule = plugin === "eslint" ? name : `${plugin}/${name}`;
  (pairs[rule] ??= new Set()).add(d.filename);
}
const out = Object.keys(pairs).sort().map((r) => ({ files: [...pairs[r]].sort(), rules: { [r]: "off" } }));
fs.writeFileSync("vp-lint.baseline.json", JSON.stringify(out, null, 2) + "\n");
console.log(`${out.length} rules, ${out.reduce((n, o) => n + o.files.length, 0)} rule-file pairs`);
' .local/scratch/lint.json
```

It is coarser than the code-rules baseline: per file and rule, not per finding, so a baselined
file can gain more of the same finding, and nothing tells you it could tighten. What keeps it
honest: a new file, or a new rule in an old file, fails as usual; the data-JSON ignore keeps the
formatter off it (toolchain skill, `references/commands.md`); and **regenerating it while
`vp lint` is green only shrinks it**, since a green run has no finding outside it. So tighten by
touch (fix a file's findings when you next change it and delete its entry) or by regenerating on
a green tree at the finish, and commit the smaller file. Its burndown is a ticket like any other
debt. A whole-tree reformat also re-records the size baselines: toolchain skill,
`references/reformat.md`.

`--changed <ref>` and `--staged` report only the files a change touches, for short output and
for the pre-commit gate; with a baseline they fail exactly what a full check would.

## Package policy

Package policy (what a package is, features, templates, `pkg-doctor`) is moving to
`~/projects/vibes-package` (owner, 2026-11-08); see `skills/README.md` and
[261108-standards-package-policy-handover](../.devnotes/tickets/open/261108-standards-package-policy-handover.md).
Link its skills `vibes-package` and `domain-doctor` as well when adopting; a repo with
collaborators waits until vibes-package has a remote, since they cannot resolve the link.

## Customers

| Repo                                | Since      | Mode                             | Notes                                       |
| ----------------------------------- | ---------- | -------------------------------- | ------------------------------------------- |
| `~/projects/_fun/football-scans`    | 2026-11-06 | hot branch `main`, many agents; push backup | first customer                              |
| `~/projects/_fun/text-geometry`    | 2026-11-06 | hot branch `main`; no remote     | the repo template; first practice publish   |
| `~/projects/stock-vibes`            | 2026-11-07 | GitHub mode (two humans); branch `chore/vibes-adoption` | first collaborator repo; tools are published, so it merges on the owner's word and the ruleset |
| `~/projects/vibes-package`          | 2026-11-08 | hot branch `main`; no remote     | package policy and tools; takes over pkg-doctor and the package skills |
