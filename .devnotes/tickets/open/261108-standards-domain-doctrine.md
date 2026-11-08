---
title: code-organization differs from the package-first doctrine (features, promotion, exports)
status: open
track: standards
created: 2026-11-08
updated: 2026-11-08
---

The owner gave the package-first, domain-driven doctrine on 2026-11-08, now written in `~/projects/vibes-package/docs/domains.md` (quoted and dated there). It extends `code-organization` and `split-file`, but differs in these places. This skill is not edited in place: the change lands with the move of `code-organization` to vibes-package ([261108-migration-policy-skills](../../../../vibes-package/.devnotes/tickets/open/261108-migration-policy-skills.md)), or here first if the owner wants it sooner.

| Topic | Skill today | Doctrine |
| ----- | ----------- | -------- |
| New sub-domain | "A new domain gets a new package when its first code lands. It does not grow inside a neighbour." | A sub-domain is a feature, born in a package (`src/<pkg>/features/<feature>/`); a new package only for a separate domain or by promotion. |
| Flat vs folder | "Flat file, then folder, then flat again"; demote a folder that shrinks to one module. | Folders for features with sub-features are preferred (they show the dependency graph); a one-module feature stays a flat file; `features/` is the standing home. Mostly emphasis. |
| Imports across workspaces | "its package name and nothing deeper" | An exported feature may be imported by subpath (`foo-model/bar`) when the package declares it; code-rules must learn that ([261108-policy-code-rules-exported-features](../../../../vibes-package/.devnotes/tickets/open/261108-policy-code-rules-exported-features.md)). |
| Promotion | only to break a cycle | A named step: a feature becomes a package once a second package needs it. |
| Main module | silent | Domain code left in the main module or loose modules is the extraction backlog (domain-doctor). |

## Done when

- [ ] `code-organization` and `split-file` say the above (at their new home if moved first).
- [ ] The `package-create` "does it deserve a package?" paragraph names features and promotion.

## Log

- 2026-11-08: filed from the vibes-package phase 1.
