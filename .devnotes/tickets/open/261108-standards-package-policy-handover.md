---
title: Hand package policy and package tools over to vibes-package
status: open
track: standards
created: 2026-11-08
updated: 2026-11-09
---

Owner, 2026-11-08: "We want vibes-repo to offload responsibility for package policy and tools to vibes-package." The new repo is `~/projects/vibes-package` (local, no remote yet). The plan, the order and each move as a repo job are its tickets: start at `~/projects/vibes-package/.devnotes/tickets/open/261108-migration-order.md`. Summary: skills `code-organization`, `split-file`, `test-doctor`, `test-tiers` first; then `pkg-doctor` with `package-create`, `package-doctor`, `cli-feature`; then pointers and the repo template. Nothing moves until the owning tracks are quiet.

**Revised 2026-11-09** (owner approved the layer model's second option,
[261109-standards-layer-model](261109-standards-layer-model.md)): pkg-doctor does **not** move.
The workspace owns the core package rules (the package<->workspace contract, `new` and the base
kinds ts, py, ts-cli, py-cli) and they stay in vibes-repo's tools. Only the optional package
rules, the opt-ins a customer repo adopts, move to vibes-package, which plugs them in through the
brand extension point ([261109-standards-brand-extension-point](261109-standards-brand-extension-point.md)).
py-model-package goes to vibes-model as a brand. The skills half follows the demux tickets:
code-organization's package half ([261109-standards-code-organization-demux](261109-standards-code-organization-demux.md))
and test-tiers ([261109-standards-test-tiers-reabsorb](261109-standards-test-tiers-reabsorb.md)).
Then revisit whether vibes-package stands on its own; if not, re-absorb it.

vibes-repo's part: wait for quiet, announce each move, remove what moved, fix mentions (`work-loop`, `toolchain`, `adopting.md`), re-point its own links.

## Done when

- [ ] The vibes-package migration tickets are revised to the decision (move 3 carries only the
      optional rules, as a brand) and closed.
- [ ] vibes-repo has no copy of a moved skill and links them from vibes-package; pkg-doctor's core
      stays here.
- [ ] `skills/README.md` and `docs/adopting.md` describe the three standards repos.

## Log

- 2026-11-08: filed. Pointer line added to `skills/README.md` and `docs/adopting.md`; nothing moved.
- 2026-11-09: owner, on where pkg-doctor belongs: "It's just as reasonable for the pkg tools to remain core to the repo because our repo is defined necessarily as a yarn+uv hybrid workspace ... Repo defines the workspace management contract and the core thing a workspace repo manages is packages." This pulls against the 2026-11-08 direction for the pkg-doctor half of the plan (the skills half is unaffected). Asked the owner whether to hold the pkg-doctor move; nothing moves meanwhile.
- 2026-11-09: pkg-doctor half on hold pending 261109-standards-layer-model (owner: "no firm decision has been made").
- 2026-11-09: revised to the owner's decision (layer model, "approved"): core package rules stay in vibes-repo; only optional rules move, through the brand extension point; vibes-package's standalone case is revisited after.
