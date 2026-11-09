---
"@heygrady/repo-doctor": minor
---

Takes `gh`, `new-repo`, `link`, `pin`, `unlink`, `links` and `rename` from pkg-doctor (PR #31). `pin` pins a host release as a set: a package's workspace siblings from the same host at one tag, refusing (naming both tags) on disagreeing dependents, a batch that splits a set, or a tagged package whose own pins name another tag. `new-repo` accepts `--keep none`, drops the removed app's AGENTS.md text, and its leftover-names report matches the example's prose names.
