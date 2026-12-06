# tecmo-super-bowl, 2026-12-06: skill friction from a storage burndown session

Source: a long `archive-upkeep` / `disk-upkeep` session in tecmo-super-bowl (ticket
`261205-storage-on-policy`), with six `commit-everything` passes (Haiku, low effort).

1. **commit-everything: `vibes-flow commit --plan` outlasts a 120 s foreground tool limit.** It
   happened in every pass in tecmo (about 100 repo workspaces) and in one in football-scans. The
   delegate moved it to the background and polled. The skill could say "run the plan in the
   background and wait for it; it can take minutes in a big repo".
2. **commit-everything: step 1 writes plans to `/tmp`.** Claude Code's environment asks for the
   session scratchpad instead, and delegates kept swapping the paths by hand. One early pass left
   `.local/scratch-commit-plan.json` behind, and the storage doctor flagged it as undesignated. The
   skill could say "the session's scratch folder (the rig's scratchpad), never `.local/` or `/tmp`
   when the rig names one".
3. **archive-upkeep / disk-upkeep: a release-builder retirement elsewhere silently changed the
   reader lists.** A ticket listing "readers that block a delete" went stale within hours. The
   asset-record reference could say "a blocked-delete ticket names its grep, not just a reader
   list, and re-runs it before acting".
4. **repo-doctor check vs pkg-doctor (withdrawn, then a smaller point):** I first reported that `yarn check`
   never gates `repo-doctor check`'s 36 errors. Wrong: pkg-doctor carries the repo layer with the baseline
   and `off` entries, and `repo-doctor check` is the strict view by design. The smaller point: two
   agents (an audit and me) read the strict output as ungated debt. The help text (`check: ... strict (no
   baseline: that is pkg-doctor check's)`) says it, but a line in the package-doctor skill would stop
   the misread.
5. **macOS st_dev renumbers on every boot or remount.** tecmo's `tools/local-storage/lifecycle.ts`
   stored root `{dev, ino}` identities, so the page-image cache refused to run after every reboot
   (fixed there: inode-only compare, `f53733ab`). Any vibes tool that records device numbers has
   the same trap. Worth a line in the toolchain's storage reference.
