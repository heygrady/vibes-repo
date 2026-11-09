# Adopting vibes-repo

How a repo becomes a customer. vibes-repo lives at `~/projects/vibes-repo`. A new repo starts
from the template (next section) and is on the standard from its first commit; an existing repo
follows the steps in the skill.

## Start a new repo

New repos start from **text-geometry** (`~/projects/_fun/text-geometry`), the repo template
vibes-repo owns (owner, 2026-11-06: "You own text-geometry as your repo template"), and are on
the standard from their first commit. The `repo-create` skill
([skills/repo-create/SKILL.md](../skills/repo-create/SKILL.md)) has the command
(`yarn repo-doctor new-repo`) and the steps after it, ending with a Customers row below.

## Adopting an existing repo

The steps (link the skills, link the packages, shape AGENTS.md, devnotes, register, and loose mode
for old debt) are in the repo-create skill:
[skills/repo-create/references/adopting.md](../skills/repo-create/references/adopting.md). The
lint baseline is in the toolchain skill
([lint-baseline.md](../skills/toolchain/references/lint-baseline.md)). Registering means a row
below and a log line here.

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
| `~/projects/_fun/sklearn-emeans`    | 2026-11-09 | hot branch `main`; no remote     | bootstrapped from text-geometry             |
