---
title: code-rules: say what is wrong in the Python re-exports warning
status: open
track: standards
created: 2026-11-06
updated: 2026-11-06
---

code-rules' Python `re-exports` warning reads "`__init__.py` only imports and lists `__all__`;
move the code into a named module." It fires when an `__init__.py` holds *more* than imports and
`__all__`, but it reads like a complaint about a file that does only that. A football-scans agent
(documents baseline, 2026-11-06) took it as contradicting `import-boundary`, which asks for a
public `__init__` of imports plus `__all__`. `code-organization` now says the two agree; the
message should too.

Waits for the CLI-framework work in `packages/*/src` to land
([261106-standards-cli-framework](../closed/261106-standards-cli-framework.md)).

## Done when

- [ ] `packages/code-rules/src/rules/entry-files.ts`: the message names the problem, e.g.
      "`__init__.py` holds code beyond imports and `__all__`; move it into a named module."
- [ ] Its test asserts the new wording.

## Log

- 2026-11-06: filed from the diagnostic-report triage.
