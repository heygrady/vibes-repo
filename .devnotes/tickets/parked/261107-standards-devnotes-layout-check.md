---
title: "code-rules check: no images, data or unknown top-level entries under .devnotes/"
status: parked
track: standards
created: 2026-11-07
---

The devnotes layout (work-loop `references/devnotes.md`) now bans images, binaries and data under
`.devnotes/` and extra top-level entries; `.operator/` and `.local/` are their homes (toolchain
`references/storage.md`). Nothing checks it yet: tecmo drifted for months before a history
rewrite found scans there. A cheap code-rules rule would warn on an image, PDF or binary under
`.devnotes/**` and on a top-level entry outside the layout.

Not urgent: tecmo is cleaned up and ignores images there; parked until a repo drifts again or the
next code-rules pass.

## Log

- 2026-11-07: filed from tecmo's devnotes cleanup (the report's fifth cause); parked.
