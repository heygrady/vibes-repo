---
title: "A work folder filed on Drive at its own path has no end date"
status: open
track: standards
from: claude (2026-12-26)
labels: [storage, google-drive]
created: 2026-12-26
updated: 2026-12-26
links:
  - 261225-standards-drive-home-budgets-portable-jobs.md
---

## Why

When a lease ends or a project is over its 10 GiB, a `.local/` folder that no code names goes to `expired/<day>/`
on Drive, with an end date, and is deleted there later. One that code names is filed at its own path
(`projects/<repo>/.local/...`) so that its reader can fetch it, as `keep` with no end. On 2026-12-26 that was
13.8 GiB in tecmo-super-bowl and 0.2 GiB in football-scans, and nothing ever takes it away.

It is small against the 1 TiB budget each project has, and the nightly table names a project that grows over 20 GiB in
a week, so this is upkeep and not an emergency.

## Done when

- [ ] A folder under `.local/` on Drive that no tracked code names any more, and that nobody fetched for 90 days, is
      reported by `vibes-scheduler storage --gdrive`; `--fix` moves it to the trash (30 days to take it back).
- [ ] `vibes_store.cache fetch` leaves the date of its last use on Drive, in the folder's `asset.json`, so that this
      can be known from any machine.
