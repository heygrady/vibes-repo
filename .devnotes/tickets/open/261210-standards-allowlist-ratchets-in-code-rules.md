---
title: "Hand-written 'only shrinks' allowlist guards become code-rules custom rules with a baseline"
status: open
track: standards
labels: [code-rules, tests, guards]
created: 2026-12-10
updated: 2026-12-10
---

tecmo has about 30 guard tests (`*guard*test*`), each with its own JSON allowlist and its own
"only shrinks / ceiling" logic (`archive_link_literals.json`, `archive_only_roots.json`,
`label-readers.json`, `printed-name-readers.json`, `coreference_current_guard.json`,
`direct-readers.json`, `raw_marker_readers.json`, ...); football-scans has 2. On 2026-12-10 one
batch of deletions broke six at once, and a hand rewrite of the code-rules baseline broke a
seventh. code-rules already has the ratchet: findings, a baseline that only shrinks, `off` with a
ticket.

## Plan

1. A code-rules custom rule kind: a pattern (regex or ast-grep) over a file glob, a message, and
   the shared baseline; declared in `code-rules.json` (no code per rule).
2. Port tecmo's guards one by one; each port deletes its test and its JSON.
3. Stale entries (deleted files) drop out of the baseline by `code-rules baseline`, not by hand.

## Built (2026-12-10, `feat/code-rules-patterns`)

`code-rules.json` `patterns`: `name`, `files` (globs, `{a,b}` braces now work everywhere),
`exclude`, `tests` (default skips test files as the guards did), `match` (a regex, or a map of
match name -> regex: the name is the finding key), `flags`, `in` (`code` blanks comments and
Python docstrings, the default; `text` is the raw file), `count` (one finding per match vs per
file and key), a `(?<key>...)` group as the key, `severity`, `message`. Findings ride the shared
baseline; `off` entries may name a pattern rule and narrow by `keys`; `code-rules baseline --adopt
<rule>` records a new rule's offenders once (raises the ceiling by exactly that many, refuses a
built-in or an already-held rule); a broken rule is a `config` error and every baseline write
refuses until it is fixed. Spec: `packages/code-rules/docs/patterns.md`.

Smoke against tecmo (`--config` in scratch, nothing written there): `archive-literal` found
exactly the guard's 125 files / 321 literals, `human-label-readers` the guard's 15 files; the
whole check took 2.8 s. ast-grep was not needed for any port below; only
`test_legacy_locator_guard.py` would want it (function scope), and it stays a test for now.

## Port plan (tecmo; run after code-rules is released and pinned)

Per guard: declare the rule; permanent on-purpose exceptions (the owning package, shims, the
builder) go in the rule's `exclude`; time-boxed exceptions go in `off` with a ticket (`keys` when
a file may keep one match name and not another); then `code-rules baseline --adopt <rule>`, check
that the adopted count equals the old JSON's (run the old test once beside it), and delete the
test, its JSON and its Python twin in the same commit. Allowlist reasons on debt entries are not
kept by the baseline: paste them into the port ticket's table first.

| tecmo guard (twins share one JSON) | rule(s) | covers? | stays a test |
| --- | --- | --- | --- |
| `local-paths/archive_link_literals_guard_test.ts` + `archive_link_literals.json` | `archive-literal` (count), `retired-archive-root` (`project-archive/tecmo-super-bowl`, `in: text`) | yes (smoke: exact) | the scan self-test goes; `archive_link_scan.ts` stays while `codemod.ts` uses it |
| `local-paths/local_roots_guard_test.ts` + `archive_only_roots.json` | `archive-only-root`: three match names (`.local/a/b`, `".local", "a"`, `Path(".local") / "a"`) with `(?<key>root)`; files add `{packages,tools}/**/*.json` minus fixture folders | caveat: the regex is generated once from 8 roots + 205 scratch names, and the 71 `localResident` prefixes become negative lookaheads; prune the dead scratch names first | `archive_roots_scan_test.ts` goes with the scan if `codemod.ts` no longer needs it |
| `player-identity/human_labels_guard_test.ts` + `player-identity-py/tests/test_human_labels_guard.py`, `label-readers.json` | `human-label-readers` (3 match names, `in: text`, shims in `exclude`) | yes (smoke: exact) | none |
| `player-identity/printed_name_guard_test.ts` + `printed-name-readers.json` | `printed-name-readers` (`possessive`, `nameHelper`, `wordList`, flag `m`) | caveat: the "helper delegates to the central reader within 600 chars" post-filter becomes a negative lookahead `(?![\s\S]{0,600}?(?:printedNameKey\(\|...))`, which does not stop at the next function | none |
| `article-corpus/readers_guard_test.ts` + `tests/test_readers_guard.py`, `direct-readers.json` | `article-corpus-readers` (11 match names, `in: text`, exclude `packages/article-corpus`, `*_fixture_factory.ts`, `testing/` is already a test folder) | yes | the five regex self-tests (lookbehinds on units/documents/release-path) may stay as one small test reading the regexes from `code-rules.json` |
| `article-corpus/coreference_legacy_guard_test.ts` + `coreference_current_guard.json` | `versioned-coreference-path` (`in: text`, JSON files too) | yes, test 1 | its 3 pointer/channel/Python agreement tests (they run uv and node) |
| `player-identity/college_guard_test.ts` + `resources/colleges/guard-allowlist.json` | `college-logic` (5 match names) | yes; entries carry tickets, so `off` with `keys` | none |
| `player-identity/printed_guard_test.ts` (+ the Python block in `scouting-report-mining/tests/test_printed_numbers.py`) | `printed-number-regex` (TS), `printed-number-regex-py` (its 4 source dirs) | yes; 4 + 3 `off` entries | the rest of `test_printed_numbers.py` |
| `player-identity/teams_guard_test.ts` + `player-identity-py/tests/test_teams_guard.py`, `resources/teams/guard-allowlist.json` | `team-text` (4 match names, `.ts` + `.py`, flag `m`) | yes; `off` with `keys` and the entries' tickets | none |
| `scouting-marker-healing/ad_filter_guard_test.ts` + `scouting-report-mining/tests/test_ad_filter_guard.py`, `ad_filter_readers.json` | `healed-page-readers` (TS `getHealedPage(`), `healed-page-readers-py`, `ad-viewport-callers`, `retired-ad-evidence` (2 files, no debt, `exclude` `**/archived/**`) | yes | none |
| `scouting-marker-healing/marker_type_readers_guard_test.ts` + `scouting-report-mining/tests/test_marker_type_guard.py`, `marker_type_readers.json` | `marker-type-readers` (TS: `\bblock(Kind\|Type)\b`), `marker-type-readers-py` (quoted keys) | yes; the 33 entries' category/why go to the ticket | none |
| `scouting-marker-healing/raw_readers_guard_test.ts` + `scouting-report-mining/tests/test_marker_pages_guard.py`, `raw_marker_readers.json` | `raw-marker-readers` (`marker-pages`, `coverage-repairs`) | yes, test 1 | `composedConsumers`: a listed file must still contain a needle (a positive check) |
| `scouting-report-mining/tests/test_layout_dataset_current_guard.py` | `versioned-layout-dataset` (`tests: true`, `^(?!.*CONTRACT).*` with `m`) | caveat: the CONTRACT line skip as a lookahead; the builder in `exclude` | none |
| `scouting-report-mining/tests/test_page_skip_readers_guard.py` | `luna-page-review-readers` (2 match names) | yes; `off` with `keys` (one entry until 261026-release-reads-page-skip-labels) | none |
| `player-identity-py/tests/test_person_evidence_table_guard.py` | `college-tables-from-resources` (one file, `^(?:TOKENS\|...)\b[^=\n]*=\s*[\[{(]`, `m`) | caveat: a regex for an AST top-level check (a literal opened on the next line slips) | or keep it: zero debt, one file |
| `local-paths-py/tests/test_pytest_collection_guard.py` | `uncollected-python-test` (path rule: files `**/{test_*,*_test}.py`, exclude the testpaths, `tests: true`, match `[\s\S]`) | caveat: hard-codes the testpaths layout; an empty file does not match | "every testpath has a glob" (reads pyproject) |
| `subprocess/tests/no_deno_spawns_test.ts` (not named guard) | `deno-spawn` (5 shapes) + `deno-config-file` (path rule) | yes, zero debt | none |
| `scouting-report-mining/tests/test_person_evidence_name_keyed_sites.py` (not named guard) | `name-keyed-identity` (`^(?=[\s\S]*A)(?=[\s\S]*B)`, one package) | caveat: the conjunction as lookaheads | `DECISION_SITES` (a positive check) |
| `apps/scouting-identity-astro/test/client_bundle_guard_test.ts` | - | no | yes: walks the import graph across files |
| `local-paths-py/tests/test_legacy_locator_guard.py` | - | no | yes: AST, per-function scope and the "resolver in the same function" exemption (an ast-grep rule kind would cover it; not built) |
| `identity-model/.../test_person_evidence_guards.py`, `corpus-build-snapshot/tests/test_stanza_probe_guard.py`, `local-storage/lifecycle_miner_guard_test.ts`, `project-50/identity_anchor_guard_test.ts` | - | n/a | yes: behavior tests of runtime guards, not source scans |

Headline: of 30 guard files (28 named, 2 found by their shape), 24 are allowlist scans and port
into about 25 rules (18 files cleanly, 6 with a caveat above); 6 stay tests (2 need more than one
file's text, 4 are behavior tests). Five tests keep a non-scan remainder (positive checks,
agreement tests, regex self-tests).

## Done when

- [x] The rule kind exists with tests and docs.
- [x] tecmo's guards are ported (the table above) or have their stated reason to stay a test (2026-12-10, tecmo `chore/guards-as-pattern-rules`; results below).

## Log

- 2026-12-10: filed from tecmo's domain review (CI-speed session).
- 2026-12-10: built the `patterns` rule kind, `--adopt` and `off` `keys` in code-rules
  (`feat/code-rules-patterns`); smoke against tecmo matched two guards exactly; port plan above.
  Waiting on the code-rules release, then the tecmo port (owner runs it).
- 2026-12-10: tecmo port done (branch `chore/guards-as-pattern-rules`, code-rules 0.7.0). 25 rules replace the guard tests (24 files deleted, 3 rewritten smaller, 1 kept whole); for every port the adopted findings equalled the old allowlist exactly (files, or file and key where the guard keyed them), so no stale entry and no pattern fix was needed. Old per-entry reasons and tickets are in tecmo git history at `de8203b97` (the commit before the first port): `label-readers.json`, `direct-readers.json`, `marker_type_readers.json`, `raw_marker_readers.json`, `ad_filter_readers.json`, `guard-allowlist.json` (colleges, teams), `archive_link_literals.json`, `coreference_current_guard.json`.
  - Ported clean: archive-literal and retired-archive-root, human-label-readers, article-corpus-readers, versioned-coreference-path, college-logic, printed-number-regex and -py, team-text, healed-page-readers (+ -py), ad-viewport-callers, retired-ad-evidence, retired-ad-census, marker-type-readers (+ -py), raw-marker-readers, luna-page-review-readers, deno-spawn, deno-config-file, name-keyed-identity.
  - Caveats that worked: archive-only-root (one generated 64 KB rule, 3 forms x 213 roots, `localResident` as negative lookaheads, key = root, 30 findings = the old 30 file/root pairs; `archive_only_roots.json` stays as the codemod's data, minus its `files`), printed-name-readers (the 600-char delegate filter as a tempered lookahead that stops at the next def/function: same 10 files), versioned-layout-dataset (the CONTRACT line skip, zero findings), uncollected-python-test (the `testpaths` glob test stays), name-keyed-identity (the conjunction; the audited-sites positive check stays).
  - Kept as a test: `test_person_evidence_table_guard.py`. The AST test allows a dict or tuple comprehension (`TOKENS: dict[...] = {k: ... for ...}`) and flags a literal; a regex cannot tell them apart, so the rule found 1 false positive in `college.py`, and a baselined presence finding on that file would hide a real new literal.
  - Time-boxed `off` did not fit: the tickets on the college and page-skip entries were closed (`off` warns "ticket is closed; turn the rule back on"), so those debts went to the baseline. The allowed-by-design modules (ad-mask and healing readers, shims, the owning package) went to `exclude`; the old "an excluded file must still match" staleness check is gone with the guard.
  - Cost: `code-rules` in tecmo went from about 1.0 s to about 4.4 s wall with 25 pattern rules (each rule re-reads its files; `deno-spawn` over every ts/py/js/sh file costs 0.6 s and `archive-only-root` 0.55 s). The guard tests it replaced were in the fast tier (tecmo `yarn test` stayed about 26 s). A shared file cache across pattern rules in code-rules would take most of it back.
  - The tests that stayed small: `readers_patterns_test.ts` (the lookaround regexes of article-corpus-readers, read from code-rules.json), `composed_consumers_test.ts` (the four composed-loader consumers), the three agreement tests in `coreference_legacy_guard_test.ts`.
