---
title: "pkg-doctor's py-model-package kind moves to vibes-model; vibes-model owns an hf skill"
status: closed
track: standards
created: 2026-11-09
updated: 2026-12-04
---

Owner, 2026-11-09: py-model-package "your call. vibes-model makes sense"; hf: "we should own
hf, possibly we want that to live in vibes-model". Both are model-domain, so they live with
vibes-model (General here, declared there).

## Done when

- [ ] Pointer ticket in vibes-model for both: the py-model-package template and an hf skill
      (Hugging Face CLI: auth, private repos, upload and download of models and datasets).
- [ ] pkg-doctor drops the `py-model-package` kind once vibes-model has its home for it (how
      vibes-model creates a model package: its own command or a template pkg-doctor can read);
      package-create says where it went.
- [ ] archive-upkeep's `hf` CLI wording links the vibes-model skill once it exists.

## Log

- 2026-11-09: filed from the owner's calls.
- 2026-12-04: closed (superseded): merged into [261109-standards-brand-extension-point](../open/261109-standards-brand-extension-point.md). Same work as brand box 3; its unfinished boxes are carried there. Backlog close-out ([triage report](../../reports/261204-backlog-triage.md)).
