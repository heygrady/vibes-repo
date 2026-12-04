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

## vibes-flow: the ceremony's done commit is refused by the commit-msg hook on long branch names

- **What happened:** `yarn vibes-flow ceremony` on `feat/market-store-backfill` (stock-vibes PR #133) stops before merge. It appends the "RELEASE CEREMONY done" line to today's log and commits it as `docs(devnotes): mark the feat/market-store-backfill release ceremony done`, which is 73 characters; vibes-hooks' commit-msg refuses headers over 72. Each rerun appends the line again and fails again.
- **Why it loops:** `land-pr` recognises its done commit only by that exact subject (`doneCommitMessage(branch)`), so a hand-made commit with a shorter subject does not count and the next run writes the line once more.
- **Fix wanted:** keep the done subject short whatever the branch name (`docs(devnotes): ceremony done` plus the branch in the body), or recognise the done commit by the log line, not the subject. Any branch name over 32 characters trips this now.
- **Also:** `finish` for PR #130 never completed (a peer's commits sat on the merged branch, and it refused to delete the branch), leaving `.git/vibes-flow-land.json` behind; the next ceremony then refused with `ceremony-state` until the record was moved aside. A landing whose merge, release and publish all completed could clear its own record and leave just the branch deletion pending.
