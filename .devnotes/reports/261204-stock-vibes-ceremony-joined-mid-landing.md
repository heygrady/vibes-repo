# Ceremony state stranded when a delegate joined a branch mid-landing (2026-12-04, stock-vibes session)

- What happened: a delegate writing in vibes-repo found `docs/relays-no-cycle` checked out with its
  ceremony in flight (PR #118 in CI). Per work-loop it joined the branch and committed locally.
  The ceremony merged #118 without that commit, then failed at finish (`git branch -d`: not
  fully merged). `.git/vibes-flow-ceremony.json` kept naming the relays branch, so a ceremony
  from the delegate's new branch refused ("ceremony-state").
- Fixed by hand: reset the local relays branch to origin (its extra commit was duplicated on
  `docs/store-policy`), reran the ceremony on it to finish, then landed `docs/store-policy` (#119).
- Gaps: work-loop / github-mode say "join the tree's branch" but not "not while its ceremony is
  past `pr`"; `vibes-flow status` could say "ceremony in flight: start your own branch after it".
  The ceremony has no resume or abandon for a record whose PR is already merged.
