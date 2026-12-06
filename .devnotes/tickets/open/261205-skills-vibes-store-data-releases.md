---
title: "vibes-store: data releases (a committed lock, a candidate line, retention by default)"
status: open
track: skills
created: 2026-12-05
updated: 2026-12-05
---

From stock-vibes ADR 0031 (`docs/decisions/0031-data-releases.md`) and its design
(`.devnotes/projects/07-synthetic-options/data-releases.md`, section 5), accepted by heygrady
2026-12-05: "The big idea is that we're not trying to keep a bunch of legacy data around for no
good reason and make sure we're intentional with the data we store and how it's managed."
stock-vibes `market-store` implements it (`data_lock.py`, `promotion.py`, `market-store promote`).

## Done when

- [ ] `skills/vibes-store/references/datasets.md`, "Versions and names": a name the code reads is
      a committed lock in the owning package (`data.lock.json`: rows, digests, keys, a snapshot
      digest); the store's own names mirror it; moving the lock is a conventional commit scoped
      to the owner, so the package version names the data version. Lines: `published` (the lock,
      the default) and `candidate` (what a publish writes; opt in by env var); a personal fork is
      the owner's env vars, never a third shared line. Connections stay in the env files (the
      lockfile-plus-env pattern of package managers, dbt, DVC).
- [ ] "Retention": never rewritten means never changed and a digest never reused; a version
      neither the lock nor the candidate names is deleted at promotion; an old version is kept
      only as an explicit lock entry with its reason (a scoreboard keeps a small derived view,
      not the old dataset); a pin to a dropped version fails loudly.
- [ ] "Lifecycle", step 5: the history row is the git commit of the lock; the registry is
      cleaned after the merge.
- [ ] `references/moving.md`, "Budgets": the publish command checks the free-tier quotas it
      touches and stops at a limit (vendor's, quoted with the date read); no other threshold.
      "Publishing": the record is the archive, or the raw responses and the code that rebuilds
      the version.
- [ ] Testing: no test tier or CI job reads live shared data; a live check is a command.
- [ ] `vibes_store` library: the lock and lines, so stock-vibes `feeds` and `vendor-fred` can
      adopt them (stock-vibes `261205-data-release-stores`).
- [ ] `publish` skill, "Commits are the input": data releases use `feat` (new coverage) and
      `fix` (a correction) scoped to the owning package.
