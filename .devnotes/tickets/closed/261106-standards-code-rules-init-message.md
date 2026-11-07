---
title: code-rules: say what is wrong in the Python re-exports warning
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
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

- [x] `packages/code-rules/src/rules/entry-files.ts`: the message names the problem, e.g.
      "`__init__.py` holds code beyond imports and `__all__`; move it into a named module."
- [x] Its test asserts the new wording.

## Log

- 2026-11-06: filed from the diagnostic-report triage.
- 2026-11-07: done. `entry-files.ts` messages now say "holds code beyond imports and exports / `__all__`"; TS `index.ts` accepts `import {a}; export {a}` (previously warned); 4 tests added in `packages/code-rules/tests/entry-files.test.ts`; Entry files paragraph in `packages/code-rules/docs/rules.md`. `yarn check` green, `yarn test` 159 passed.
