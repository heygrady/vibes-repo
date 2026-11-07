# Changesets

Kept by `vibes-publish` (vibes-repo `packages/publish`): after each `feat`, `fix`, `perf`,
`revert` or breaking commit, the post-commit hook rewrites `<folder>.md` (node packages) or
`python/<folder>.md` (uv members) from that package's commits since its last version, and
commits it as `chore(<folder>): update changeset`. Don't edit those; they are rewritten.

A hand-written changeset (`changeset add`, or any other `*.md` here) is applied as written.
`yarn vibes-publish status` shows the next versions; the `publish` skill runs the version step.
