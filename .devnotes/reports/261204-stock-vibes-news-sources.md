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
- Commit hooks: when the commit-msg check (header length) or the pre-commit check rejects a
  commit, the files stay staged and the next `git commit` that passes sweeps them all in under
  its own message (here a `docs:` commit took three packages' `feat` work, which matters under
  history-only versioning). The hook output only shows on stderr the agent filtered. Worth: the
  hook printing "nothing committed; N files still staged", and work-loop telling agents to check
  each commit's exit status.
