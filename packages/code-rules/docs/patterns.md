# Pattern rules (`patterns` in `code-rules.json`, `src/rules/patterns.ts`)

A repo's own "only shrinks" rule, declared, not coded: "no new direct reader of the label log",
"no cwd-relative `.archive` literal". Before this, each was a guard test with its own JSON
allowlist and its own stale-entry, ceiling and reason checks, and deleting files broke them one by
one. A pattern rule is a regex over the files a glob picks; each match is a finding of the rule,
so the shared baseline holds today's offenders and only shrinks, `off` holds the on-purpose
exceptions, and a file that stops matching (or is deleted) leaves the baseline through
`code-rules baseline`, never by hand.

```json
{
  "patterns": [
    {
      "name": "archive-literal",
      "files": ["{apps,packages,tools}/**/*.{ts,tsx,js,mjs,py,astro}"],
      "exclude": ["packages/local-paths", "packages/local-paths-py"],
      "match": "[\"'`]\\.archive(?:/|[\"'`])|\\}/\\.archive/",
      "count": true,
      "message": "use archivePath() (TS) or archive_path() (Python)"
    },
    {
      "name": "human-label-readers",
      "files": ["{apps,packages,tools}/**/*.{py,ts,tsx,mjs,js}"],
      "exclude": ["packages/player-identity/human_labels.ts"],
      "in": "text",
      "match": { "label-log": "player-mention-labels", "p44-references": "player-identity-p44" },
      "message": "read the labels through @tecmo/player-identity/human-labels"
    }
  ]
}
```

| Field      | Default   | What                                                                                                   |
| ---------- | --------- | ------------------------------------------------------------------------------------------------------ |
| `name`     | required  | the rule's name (lower-case, hyphens); not a built-in rule's. Findings, `off` and baseline ids use it  |
| `files`    | required  | globs on repo-relative paths: `*`, `**`, `?`, `{a,b}`; a folder covers what is inside it               |
| `exclude`  | none      | globs taken out (the owning package, its shims)                                                       |
| `tests`    | `false`   | test files are skipped unless `true` (below)                                                           |
| `match`    | required  | one regex, or a map of name -> regex: each name becomes the finding's key                              |
| `flags`    | none      | any of `i`, `m`, `s`, `u`, `v` (`g` is always on)                                                      |
| `in`       | `"code"`  | `code`: comments blanked first (TS/JS/Astro `//` and `/* */`; Python `#` and triple-quoted strings); string literals kept. `text`: the raw file |
| `count`    | `false`   | `false`: one finding per file and key (presence); `true`: one per match, so a count per file ratchets  |
| `severity` | `"error"` | or `"warning"`                                                                                         |
| `message`  | required  | what to do instead; the check adds the key and the line (`label-log: read ... (line 12 and 2 more)`)   |

- **Files** are what git would track that are there now (any extension, JSON included), or
  outside a git work tree everything outside dot, build and install folders. Git-ignored files
  never count.
- **Test files** (the guards' own exemption): `*_test.ts`, `*.test.ts`, `*.spec.ts`, `test_*.py`,
  `*_test.py`, `conftest.py`, and anything under a folder named `tests`, `test`, `__tests__`,
  `testing`, `fixtures` or `e2e`.
- **Keys.** A finding's key is its match name, the text of a named group `(?<key>...)` in the
  regex (which root a file names), or both (`name value`). The baseline records `<rule> <key>`, so
  the regex can change without turning debt into new errors as long as the keys hold. Renaming a
  rule or a match name re-keys its debt: adopt it again under the new name.
- **One file at a time.** A rule sees one file's text. Positive checks ("this file must still say
  X"), cross-file checks (an import graph), AST scopes ("unless the enclosing function calls the
  resolver") and data checks stay tests. Regex tricks get some of the way: `^(?!.*CONTRACT).*x`
  with `m` skips a marked line, `^(?=[\s\S]*A)(?=[\s\S]*B)` needs both in one file. An
  empty match is never a finding.
- **A broken entry** (a bad regex, a missing field, a taken name) is a `config` error and checks
  nothing, and `code-rules baseline` (all three forms) refuses to write until it is fixed: a rule
  that finds nothing would drop its debt or record none.

## Landing a rule in a repo with debt

1. Declare the rule. `code-rules` now fails on every offender.
2. On-purpose exceptions (the builder that owns the file, a frozen historical step) get `off`
   entries: `rule`, `paths`, optional `keys` (only those match names), `reason`, `ticket`. Debt
   does not go in `off`.
3. `code-rules baseline --adopt <name>` records the rest as debt: it adds that rule's findings to
   the baseline (starting one in a strict repo) and raises the ceiling by exactly that many. It
   refuses a built-in rule and a rule the baseline already holds debt for, so it cannot reopen
   a ratchet.
4. From then on the rule only shrinks like any baselined finding: a new offender fails, a fixed or
   deleted one is counted as fixed until `code-rules baseline` drops it.

Tests: `tests/patterns.test.ts` (validation, code vs text, keys and groups, flags, braces, the test
exemption, the check, adopt, tighten after a delete, `off` by key, a broken rule).
