# Loose mode (`src/loose.ts`, `baseline.ts`, `off.ts`, `changed.ts`)

For a repo with a lot of debt: police new work, count the old. There is no mode flag. A repo with
no baseline file and no `off` entries is strict mode, exactly as before; each of the three pieces
below is opt-in and works alone.

## The baseline (`code-rules.baseline.json`)

`code-rules baseline --init [--ticket <id>]` records today's findings (after `off`), once, at
onboarding. The file sits beside `code-rules.json` (`"baseline": "<file>"` there renames it).

```json
{
  "created": "2026-11-07",
  "ticket": "261106-adoption-tecmo",
  "ceiling": 2109,
  "files": {
    "tools/local-storage/lifecycle.ts": {"lines":14259},
    "apps/x/build.py": {"lines":694,"findings":["import-boundary deep y.models"]}
  }
}
```

- **One entry per path**, sorted, one line each, so a diff shows which file moved. A size finding
  is recorded as `lines`; any other as `<rule> <key>`, where the key is the stable part of the
  finding (`deep <specifier>`, `outside <specifier>`, `undeclared <name>`, `star`, `entry-code`,
  the bucket name, the dependency), so rewording a message does not turn debt into new errors.
  The same id twice means two findings.
- **Counted, not failed.** A finding the baseline holds is left out of the output and counted on
  the summary line. Everything else reports as in strict mode.
- **A file may shrink, not grow.** At or under its `lines`: debt. Over it: an error, `grew 600 ->
  610 lines (the baseline only shrinks)`, even if it is still under its old size's next split.
  Between 300 and 500 the warning is the usual one.
- **New is on policy:** a new file, a new deep import in an old file, a fixed finding that comes
  back. A renamed file is new too (the baseline is by path).
- **It only tightens.** `code-rules baseline` (no `--init`) lowers each `lines` to today's and
  drops what was fixed, and never adds: a new finding stays an error and the command says so.
  `ceiling` follows the total down. A check never writes the file; when it could tighten, the
  summary says by how much (`3 fixed, 2 shrank; run "code-rules baseline"`).
- **The ceiling guards hand edits.** A baseline holding more entries than its `ceiling` is a
  config error. `--init` refuses to overwrite a baseline; `--init --force` starts over and says
  what the ceiling was.
- **A new pattern rule is adopted once.** `code-rules baseline --adopt <rule>` adds that one
  declared rule's findings and raises the ceiling by exactly that many; it refuses a built-in
  rule or one the baseline already holds debt for ([patterns.md](patterns.md)). All three forms
  refuse to write while a pattern rule is broken.

**After a whole-tree reformat** (a formatter switch, a new `printWidth`), wrapping grows baselined
files past their `lines` and pushes some over the size lines. That is the one routine case for
`--init --force`: in the same repo job, on a tree that was green before the reformat, so it
re-records only what the formatter moved (toolchain skill, `references/reformat.md`). Lines stay
the unit, as an editor counts them; there is no format-stable count.

**Lint findings** are not code-rules': oxlint's are baselined in `vp-lint.baseline.json`, a list
of per-file rule-off overrides that `vite.config.ts` loads (vibes-repo
`skills/toolchain/references/lint-baseline.md`).

## Rules off (`off` in `code-rules.json`)

For practices a repo keeps on purpose, not debt:

```json
{
  "off": [
    { "rule": "re-exports", "kind": "deno", "reason": "mod.ts gathers and implements here", "ticket": "2611-deno-to-vite-plus" },
    { "rule": "file-size", "paths": ["tools/project-*"], "reason": "finished studies, archived next", "ticket": "2611-project-folders" }
  ]
}
```

- **Scope:** `paths` (globs on repo-relative paths: `*` in a segment, `**` across, `?` one
  character, `{a,b}` either; a folder pattern covers what is inside it), `kind` (`node`, `deno`,
  `py`, `none` for a folder with no manifest, or `app`, `package`, `tool`, `template`), both, or
  neither (repo-wide). `keys` narrows it to findings with those keys (a pattern rule's match
  names), so a file may keep one match and not another.
- **`rule`** is a built-in rule or a pattern rule the config declares.
- **`reason` and `ticket` are required.** Without them, or with an unknown rule or kind, the entry
  is a `config` error and turns nothing off.
- **A closed ticket warns** ("turn the rule back on") but the entry still applies. The ticket is
  looked up under `.devnotes/` by file name (`<ticket>.md`); closed means a `closed/` or `done/`
  folder on its path, or `status: closed|done|completed|cancelled|superseded` in its front matter.
- `sizeExemptions` stay as they are: one file, a `max`, a reason (a decision, not debt).

## Changed files (`--changed <ref>`, `--staged`)

Per-file findings only for the files in the change: `--changed <ref>` is what changed since the
merge-base with `ref`, plus the working tree and untracked files; `--staged` is the index (for
the pre-commit hook). A folder finding counts when the folder holds a changed file.

Repo-wide rules (`dependency-direction`, `ownership-map`) run in full and are reported when the
change touches a manifest of the workspace involved (or the ownership doc; for a Deno member or a
folder with no manifest, any of its files, since its imports are its dependency list). Config
findings always show. The summary says how many files the change had and how many findings
elsewhere were not shown.

With a baseline this changes nothing about what fails: an untouched file cannot regress. It is
for speed of reading and for strict repos that want to police only what a commit touches. A bad
ref is a usage error (exit 2).

## Elsewhere (`--config <file>`)

`check` and `baseline` read `code-rules.json` from another place, and the baseline beside it, so
a repo can be measured without writing into it (how the tecmo numbers in the legacy-mode plan
were taken).

## Output

```text
error file-size     tools/project-47/corpus_smoke.ts
                    grew 2104 -> 2131 lines (the baseline only shrinks); bring it back to 2104 or split it.

code rules: 1 error(s), 0 warning(s); legacy: 2,109 baselined in 1,373 files (3 fixed; run "code-rules baseline"); 1 rule(s) off (12 finding(s)). See the code-organization skill.
```

Tests: `tests/patterns.test.ts` (adopt, `off` by key), `tests/loose.test.ts` (strict unchanged, init, grow, shrink and tighten, new work, never
adds, refuse and force, ceiling, config elsewhere), `tests/off.test.ts`, `tests/changed.test.ts`.
