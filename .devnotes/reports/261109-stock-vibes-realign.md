
## Fresh-machine smoke test (stock-vibes, Docker Ubuntu 24.04)

- **Personal repos have no Read collaborator role.** `PUT .../collaborators/<login> -f permission=pull`
  is refused ("Cannot assign ... permission of read"); collaborators on a user-owned repo get
  write. gh-repo and repo-create `references/adopting.md` say "read access to vibes-repo": true
  but it reads as if Read were grantable. Worth a line: write is the only level, and the
  "main by PR only" ruleset is what keeps it safe.
- **`vp env which node` fails before node's first use** on a fresh machine ("Node.js 26.13.0 is
  not installed"); run `node -v` first. If a vibes-repo doc lists that check order, swap it.
- **A collaborator's package read is unproven by the owner.** Private user-owned packages linked
  to vibes-repo: whether a repo collaborator can read them can only be checked with their token
  (`yarn npm info @heygrady/pkg-doctor`). gh-repo could name that check.
- Otherwise green: install, doctor, check, test, build, hooks, commitlint, pre-push guard, vibes-flow.
