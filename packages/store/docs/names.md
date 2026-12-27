# Names and pins

- **A name** (`current`, `next`) points at one published version. `SQLiteNames.point` moves it
  with a reason and keeps every move, so `resolve` gives the newest and a rollback is the same move
  back. A name is never also a version id of the dataset, and never points at a retired version.
- **A pin** records what a run read, by each version's identity: `Pin` holds (dataset, version)
  with its manifest sha. A store of one-file, content-addressed versions pins each by its file's
  sha instead (a workbench repo's `MarketPin`, block to digest), which also covers versions cached but
  never published. Two shas for
  one version is `PinMissing`; `check(catalog)` proves the catalog still holds exactly those, so a
  replay reads the same bytes.
