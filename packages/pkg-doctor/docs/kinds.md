# Kinds: the package kind in the manifest

Every workspace records its package kind in its manifest, so rules key on it instead of guessing.
`new` writes it; `fix --rule kind` infers it for an existing workspace, from the strongest
evidence that matches: a `bin` is `ts-cli`, a `[project.scripts]` table `py-cli`, a
`src/<module>/features/registry.py` `py-model-package`, `datasets.py` and `products.py` beside a script `py-store`; failing those, the folder (`packages/`
is `ts` or `py`, `apps/` is `ts-app` or `py-app`). No match, or two at once (a model package
with a CLI), is left to the owner: the warning lists the kinds to choose from. `skills` is
recorded by hand. A workspace with both manifests, neither, or only `deno.json` gets no `kind`
finding until its `manifest` or `deno-only` one is fixed.

The registry (`src/kinds/registry.ts`) is one shape per kind, `{ manifest, describe, make?,
evidence?, fallback? }`. The base kinds ship here as the built-in brand (`src/kinds/brands.ts`);
each brand declared in `vibes.json` merges its own in through `knownKinds(root)`, which `new`,
`new --list`, `check` and `fix` all read, a later brand winning a name ([brands.md](brands.md)).
A kind no declared brand supplies is unknown here: a warning that names the declared brands,
not an error. A kind named `*-cli` is a CLI (code-rules `main-guard`).

Inference is exactly-one-wins (`src/kinds/infer.ts`): the kinds of the workspace's manifest
whose evidence matches, the strong ones first; a fallback kind (the folder alone) counts only
when no strong one matched. That keeps a brand's kind, with its own strong evidence, ahead of
the base kind it refines, and never lets `fix` guess between two. `fix` only fills a missing
kind; it never changes one that is recorded.
