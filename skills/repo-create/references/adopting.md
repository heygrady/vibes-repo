# Adopting the standard

How an existing repo becomes a customer (a new repo starts from the template instead: the
`repo-create` skill). vibes-repo lives at `~/projects/vibes-repo`. Steps 1-4, then loose mode for a
repo with old debt.

## 1. Link the skills

vibes-repo's skills are one package, `@heygrady/vibes-repo-skills`, pinned like a tool. The core
skills are linked into `.agents/skills`; the optional ones are uncommon and stay unlinked
([skills/README.md](../../README.md) is the catalog, and its Tier column is what the command
reads). It installs from GitHub Packages like the tools, so it needs a few things first:

- the `.yarnrc.yml` `npmScopes.heygrady` block, `npmMinimalAgeGate: 7d` and
  `npmPreapprovedPackages: ["@heygrady/*"]` (cross-repo skill, Pinning traps; toolchain
  `references/sharing.md`, The age gate);
- a `read:packages` token (toolchain `references/sharing.md`);
- a `pkg-doctor` that has the `skills` command (1a).

Then, from the repo root:

```sh
yarn add -D @heygrady/vibes-repo-skills   # `pin` changes only a package something already declares
yarn pkg-doctor skills                    # core skills linked; old absolute links repaired
[ -e .claude/skills ] || { mkdir -p .claude && ln -s ../.agents/skills .claude/skills; }
```

`AGENTS.md` and `.agents/skills/` are the shared conventions most coding agents read; `CLAUDE.md`
(`@AGENTS.md`) and `.claude/skills` point Claude Code at the same files. Claude Code is the
mainline; other agents (Codex, agy) use these files as they are, with no adapters.
Repo-only skills sit next to the links as real folders. Commit the links and the manifests:
worktrees and other clones get them. The links are **relative** into
`node_modules/@heygrady/vibes-repo-skills/`, so they resolve for any repo, worktree or
collaborator on any machine, and dangle harmlessly until `yarn` installs the package (the bootstrap
already runs it). A repo that keeps ADRs also adds the optional `record-decision`
(`yarn pkg-doctor skills --add record-decision`).

- **agy needs this too.** It loads a skill only when its real path is inside the repo, so an
  absolute link or one through a linked checkout is invisible to it (agent-workers skill,
  `references/onboarding.md`).
- **The check:** `yarn pkg-doctor` warns `skill-link` for each `.agents/skills/` link that is an
  absolute path or points at nothing, with the fix on the line (this step). A warning only, so a
  legacy repo is not blocked.
- **Other repos' skills.** `example-models` and `vibes-package` keep skills in their own `skills/`
  folders and do not yet publish them as packages; a repo that uses one (`label-rig`,
  `domain-doctor`...) links it by absolute path until they do. Such a link is the one portability
  gap left, and the `skill-link` warning names it. The fix is the same shape as this package: a
  `skills/package.json` (`"vibes": { "kind": "skills" }`) with a catalog README, published to
  GitHub Packages, then `yarn add -D` it and `pkg-doctor skills --package <name>`.
- **Latest:** `yarn repo-doctor pin --latest` bumps the package (and re-links); `links` says when a
  pin is behind. A change to a skill reaches a customer when it bumps, not before.
- **Co-developing a skill:** `yarn repo-doctor link ~/projects/vibes-repo/skills` points the same
  links at the live checkout (a `portal:`, so off `main` in GitHub mode); `pin` puts the published
  version back. Details: repo-doctor `docs/skills.md`.
- These moved from pkg-doctor to repo-doctor (1a links both): `pin`, `link`, `links`, `gh` and
  `storage` need `@heygrady/repo-doctor`; pkg-doctor no longer routes them.

## 1a. Link the packages

```sh
for p in vibes-config code-rules repo-doctor pkg-doctor git-hooks publish; do
  yarn link -r --private ../vibes-repo/packages/$p   # then "@heygrady/<p>": "*" in devDependencies
done
yarn vibes-hooks install
```

Link every package you use **and the ones it depends on**: `git-hooks` depends on `publish`, so
linking `git-hooks` alone fails with `Workspace not found (@heygrady/publish@workspace:*)`. The
linked package's own `workspace:*` dependency resolves through your `resolutions` entry for the
other package, so each needs both its `portal:` resolution (`yarn link` writes it) and a `"*"`
devDependency. `code-rules`, `repo-doctor` and `vibes-config` stand alone. `pkg-doctor` needs
`code-rules`, `repo-doctor` and `vibes-config`; `publish` needs `repo-doctor` and `vibes-config`;
`git-hooks` needs `publish`. `-r` writes a relative `portal:../vibes-repo/...`, so it resolves for
any repo or worktree that sits next to vibes-repo, on any machine and for any collaborator, not
only under `/Users/<name>`.
`yarn vibes-hooks install` in a worktree sets the hooks for that worktree only. A repo that
had other hooks (`vp config --hooks`, husky) drops their install script first, or the next
`yarn` points `core.hooksPath` back at them.

**A repo in GitHub mode** (collaborators, CI) cannot keep these links on `main`: a runner and a
collaborator without the clone cannot resolve them (cross-repo skill). It adopts on a branch,
and the branch merges once vibes-repo's tools are published to GitHub Packages and pinned
(`yarn repo-doctor pin <name>`); each collaborator needs access to vibes-repo (write, on a
user-owned repo: `gh-repo` skill) and a `read:packages` token (work-loop
`references/github-mode.md`, Access and repo setup). Then write the root `vibes.json` (toolchain
skill, `references/vibes-config.md`). Python packages, when one is shared, use a uv path source
(toolchain skill, Sharing across repos).
These are the standing links; other repos' packages follow the `cross-repo` skill (linked while
developing, published once stable), and the `.yarnrc.yml` `npmScopes` block for `@heygrady`
comes from the template (toolchain `references/sharing.md`).

**Adopting the PR ceremony** (a GitHub-mode repo, or any repo that wants `main` by PR only) takes
these in one pass; each has its home in the skills:

- `vibes-flow` linked or pinned (it runs branch, commit, land and the release ceremony), and
  `vibes.json` `publish.prs`. The ceremony lands the PR in code (`vibes-flow land`: CI, merge,
  the release run when the PR versioned, the finish; the ceremony versions on its PR), so a delegate may run `yarn vibes-flow
  ceremony` end to end. In Claude Code, an allow rule for it in `.claude/settings.json` helps
  outside auto mode (work-loop `references/github-mode.md`, The release ceremony);
- the release workflow on `main` running `yarn vibes-publish ci` (vibes-repo
  `packages/publish/docs/ci.md`), which tags and publishes what the PR versioned, on a push that changes a `CHANGELOG.md` (no version PR);
- `vibes-hooks.json` `protectedBranches` and the pre-push hook (`yarn vibes-hooks install`);
- CI (toolchain `references/ci.md`, The CI contract) and the `main` ruleset with no
  required check, plus delete-on-merge and Actions allowed to create PRs (`repo-doctor gh
  protect`, `repo-doctor gh`, `gh-repo` skill);
- `.yarnrc.yml` with the `npmScopes.heygrady` block, the age gate and
  `npmPreapprovedPackages: ["@heygrady/*"]` before the first pin (cross-repo skill, Pinning
  traps; `yarn pkg-doctor fix --rule age-gate` writes the gate and exemptions);
- `docs/storage.md`, since `repo-doctor storage` errors without it (`disk-upkeep` skill).

Versions (opt in): set `vibes.json` `publish.strategy` (`tags` or `registry`); no
`.changeset/config.json` is needed. `.changeset/` holds only a `README.md` (copy vibes-repo's) and
hand-written overrides. `yarn vibes-publish status` shows what the commits so far would bump;
nothing is kept between commits (toolchain skill, Git hooks and versions; `publish` skill;
[ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md)).

## 2. Shape AGENTS.md

Use the `agents-doctor` skill: it holds the policy (what the root `AGENTS.md` says and in which
order, nested files, `CLAUDE.md` as `@AGENTS.md`, the line budget) and the template. Rename any
root script that is off the command contract (toolchain skill, `references/commands.md`) in the
same pass, everywhere it is named. The template's "Humans running a session" line points the
people driving sessions at the operator's primer; a repo with a page of its own for that
(its `docs/operating.md`) shrinks it to what is only true there and links the primer.

## 3. Devnotes

`.devnotes/` per the work-loop skill's
[devnotes reference](../../work-loop/references/devnotes.md). An existing system is moved onto it
as a repo job (see "Moving an old layout" there); the repo's `README.md` adds specifics only.

## 4. Register

Add a Customers row and a log line in vibes-repo (it keeps the list).

## Legacy repos (loose mode)

A repo with years of debt (hundreds of files over 500 lines, deep imports, folders with no
manifest) cannot pass strict mode, and should not wait for the splits to start the normal work
loop. Loose mode polices new work and counts the old, with the same tools and the same
workflow; there is no mode flag. Use it when the strict findings run to dozens and fixing them
is weeks of repo jobs; a repo with a handful fixes them, or exempts one file with a reason
(`sizeExemptions`).

**Set up** (one repo job, on a quiet tree; `example-legacy`'s was the first):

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
5. **Lint baseline**, when `vp lint` has findings `--fix` cannot fix (toolchain skill,
   `references/lint-baseline.md`).
6. File the boundary tickets: one per area that needs splitting, archiving or deleting, broad
   ones parked with a reopen condition ("the next feature there"), the worst live file open.

**How it shrinks.** Every check fails a baselined file that grows, any new file over the line,
and any new deep import, even in an old file; a file may only shrink. When the summary says the
baseline can tighten (`3 fixed, 2 shrank; run "code-rules baseline"`), run `code-rules baseline`
and `pkg-doctor baseline` at the finish and commit the smaller file: it lowers line counts to
today's, drops what was fixed, never adds, and the `ceiling` follows the total down. An `off`
whose ticket closes warns until the rule is turned back on. When the baseline is empty, delete
it: the repo is strict.

`--changed <ref>` and `--staged` report only the files a change touches, for short output and
for the pre-commit gate; with a baseline they fail exactly what a full check would.
