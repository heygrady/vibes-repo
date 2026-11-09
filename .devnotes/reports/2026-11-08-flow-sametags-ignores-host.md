# flow pin: sameTags tags a package from a dependent in another repo

Tecmo ceremony after flow 0.1.5: `pin-failed (match-core: no tag embeddings@0.1.0 in vibes-model)`.
`sameTags` (packages/flow/src/features/ceremony/pin.ts) tags a link with its dependent's latest tag
but never checks the dependent is in the same host repo as the dependency. embeddings (football-scans)
depends on match-core (vibes-model), so match-core was handed `embeddings@0.1.0`. The doc comment
says "in the same host"; the code does not compare `readHost(...).repo`.

Second snag, not a tool bug: embeddings@0.1.0 was tagged with `match-core = { git, tag = "rig-core@0.3.0" }`
in its own pyproject (a wrong tag for match-core). Pinning embeddings@0.1.0 + match-core@0.2.0 in a
consumer gives uv "conflicting URLs for match-core". The producer needs embeddings@0.1.1 pinned at
match-core@0.2.0. Suggest the pin step (or release-first guard) check that a tagged link's own
source pins agree with the batch being pinned.
