# stock-vibes, 2026-12-04: news sources session (EDGAR, library-collect)

- commit-everything: `git commit -- <old path>` for a staged rename fails once the old path has
  left the index; the delegate fell back to a plain commit. The skill could say how to commit a
  staged rename.
- board-upkeep: no guidance for an operator file that is gitignored (`.operator/*.md`) and must
  move into the devnotes; the delegate used plain `mv`. Say so in the skill.
- data-pull (repo-local in stock-vibes): listed a fixed set of shared vendors, so a new shared
  vendor (EDGAR) looked forbidden; fixed in the repo. Shape: point at the register instead of a list.
- market-store has no command to drop an unpublished block fetched wrong (a bad acceptance-time
  parse); removed by hand (block file, raw, fetch-log rows). Worth a `drop --unpublished` verb.
