# model-package: no step for designing a new model; two rules in it were missed anyway

From football-scans, 2026-11-13 (lead session, continuation-model's origin pre-filter). Skills:
`model-package`, `deberta`, `delegate`.

## What happened

A pre-filter classifier existed as gradient boosting on code features. The lead set out to replace
it with a transformer and, in about three hours, launched three different builds through a worker
(a DeBERTa classifier, a nine-token transformer over Gemma vectors, a lane-window redesign), each a
reaction to the owner's last comment, none planned. The first trained model was worse than the
sklearn one. Along the way the worker copied 5 GiB of vectors out of the archive to train on, pinned
one of six vector products and reported 31,072 false "missing" vectors, and a 290-item page read was
started to find causes. The owner: "We seem to be randomly reaching for things without actually
planning. Acting before thinking is a problem for something like this where we're creating
something new", and "We have some skills for making models but they might not cover what we're
doing now."

The real cause, found afterwards from saved scores in ten minutes: the downstream model had never
been trained on the commonest kind of origin, so the pre-filter was carrying its correctness. No
better filter was the fix.

## What the skill already says, and was not followed

- "The pilot model is the same kind: gradient boosting on code features, then with embeddings
  added, before any transformer. A transformer earns its place by beating that on the holdout."
  The middle step was skipped.
- "Never assemble a shadow dataset"; read vectors where they are. The 5 GiB copy.

The lead named the skill in the worker's brief without reading it. `delegate` could say: a skill
named in a brief is one the delegator has read for this task.

## What the skill lacks

A **design step for a new model or a new model kind**, before the build, short enough to be used:

1. The job and its one measure, and what the model is *for* in the stack (is it a guard for another
   model's blind spot? then look there first).
2. Read the current model's errors by cause from saved outputs before choosing inputs; a spot check
   of 5 to 10 pages, never a survey that lands no dataset.
3. Check that training, validation and deployment ask the same population; a measure that only
   covers the trained population hides this.
4. The ladder (already in the skill), with a stop rule written first.
5. Borrow the recipe from the sibling model of the same kind in the repo (here: the region page
   transformer: reduced vectors, 12 epochs, four seeds) rather than a recipe from another kind.
6. How the context is sampled, taken from an existing context recipe where one exists.
7. Data access named before the build: which product, which reader, proof of coverage.
8. A one-page design the owner reads before the first job is launched.

Also worth a line in `deberta` or `model-package`: when a listwise model's inputs hold out a class
of origins as "someone else's answer", the layer must not ask that class, or the class must be
sampled into training; and the validation set must include it either way.

## Evidence

football-scans `packages/continuation-model/docs/origin-proposer-design.md`, `v15-design.md`,
`.devnotes/projects/20-road-to-tecmo/reports/261113-origin-proposer-transformer-build.md`,
ticket `261113-embeddings-vectors-served-as-a-layer.md`.
