# When a domain gets its own repo

A domain grows from a module to a feature to a package (the skill above, `split-file` for the
feature-or-package test). Some go one step further and outgrow the repo: `example-models` and
vibes-package left vibes-repo that way. Owner, 2026-11-09: watch for "domains [that] deserve to
be split out because they have their own universe of sub-domains or a sufficient quantity of
tooling that customers need that are not necessarily suited for the core ... workspace or ...
cover such a foundational concept that needs its own space to capture the types of nuances it
covers."

## The signals

A domain is a candidate when several of these hold:

- **Its own universe.** Several packages, skills or references that mostly talk to each other:
  its tickets rarely touch the rest of the repo, and it has (or wants) its own track.
- **Tooling customers take apart from the core.** Repos would pin or link this part and not the
  rest; the core's own tools do not import it.
- **A foundational concept with nuances.** Its rules need room (their own docs, reports,
  migrations, tracks) that would crowd the repo's main purpose.
- **Its own cadence.** It releases, breaks or is reviewed on a different rhythm than the rest,
  or for different consumers.
- **Its own machinery.** It needs hardware, data, credentials or services the rest of the repo
  does not (a GPU host, a dataset, an external account).

And it should stay when these hold:

- **The core's tools depend on it**, or it depends on their internals: the split would create a
  link that must sit side by side long term (the antipattern; `cross-repo` skill).
- **One small package or one skill**: a package boundary already gives it room.
- **It is still finding its shape**: a split freezes the boundary; move it once the domain's
  words and seams are clear.

Name the signals in a ticket on the domain's track; the owner decides (a new repo is
structural, and its remote is outward-facing). Recommend one of: split now, watch (with the
signal that would tip it), or keep.

## How the split runs

1. **The new repo** from the template: `repo-doctor new-repo` (the `repo-create` skill), with its
   own tracks for the domain.
2. **A handover ticket in each repo.** The new repo holds the migration plan as tickets, one per
   move, in order; the old repo holds one pointer ticket naming them and its own part (wait for
   quiet, remove what moved, fix mentions, re-point links). The model is vibes-repo's
   `261108-standards-package-policy-handover` with vibes-package's `261108-migration-order`.
3. **Each move is a repo job** in both repos (`work-loop` step 1a): the owning tracks quiet, the
   move announced in both logs, landed in small green passes. Code moves with its tests and
   docs; skills move with the package that enforces them. No copy stays behind and no shim
   beyond one release of an alias that says where the command went.
4. **Consumers pin it** from its new home (`cross-repo` skill: the rename on the first
   cross-repo customer, publishing, the pin), and the standing links into vibes-repo are
   re-pointed. A skill that moved is linked from its new repo.
5. **Tell the customers.** A log line naming the behavior change, the skills catalog and
   repo-create's `references/adopting.md` updated, and an `agents-doctor` pass on each customer whose skill links
   or commands changed.
