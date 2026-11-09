# vibes-flow ceremony: pin check counts relink-only commits as unreleased code

Tecmo ceremony, 2026-11-08. `vibes-flow ceremony` refused (pin-failed): football-scans has 2 commits in
`packages/embeddings` since `embeddings@0.1.0`, "so a pin would lack code this branch may use".
Both commits (099791f, 555beee, `chore(repo)`) only edit `packages/embeddings/pyproject.toml`
(rig-core/match-core pin and relink). No code differs. The path-based check cannot tell a manifest
relink from code. Suggest: ignore commits that touch only the manifest/lock, or compare the
published tree minus pyproject; otherwise every pin/relink in the owner repo forces a new tag.
Also: `vibes-flow unhold "ceremony pin-failed"` refused (needs the full hold text; the error
message suggests the short form, which does not match).
