# Loose mode (`src/loose.ts`, `pkg-doctor.json`)

The same shape as code-rules' loose mode, on code-rules' primitives (`@heygrady/code-rules`:
`validateOff`, `isOff`, `applyBaseline`, `readBaseline`...;
[code-rules/docs/loose-mode.md](../../code-rules/docs/loose-mode.md) has the full rules). With
no baseline file and no `off` entries it is strict mode.

```json
{
  "off": [
    { "rule": "tests-layout", "kind": "deno", "reason": "Deno *_test.ts beside the code", "ticket": "2611-deno-to-vite-plus" },
    { "rule": "uv-member", "paths": ["tools/embedding-runtime"], "reason": "own lock (transformers >= 5.19)", "ticket": "2611-adoption" }
  ]
}
```

- **Baseline** (`pkg-doctor.baseline.json` beside the config; `"baseline"` renames it): one entry
  per workspace folder, its findings by rule (`node-internal-dep` adds the dependency). A
  workspace's baselined findings are counted, not failed; a new workspace must be on policy, and
  a new finding in an old one fails. `pkg-doctor baseline` drops what was fixed and never adds;
  `--init` refuses an existing baseline without `--force`; more entries than `ceiling` is a
  config error.
- **Off:** `paths` globs or `kind` (`node`, `deno`, `py`, `none`, `app`, `package`, `tool`), with
  a required `reason` and `ticket` (else a `config` error, and nothing is turned off); a closed
  ticket warns. `fix` leaves a rule that is off alone. uv registration is one fix (member, root
  dependency and source together), so any of the three off for a folder stops it there.
- **Neighbours:** a whole-tree reformat re-records the code-rules baseline, not this one, unless a
  rule here counts something the formatter moved (toolchain skill, `references/reformat.md`);
  oxlint findings go in `vp-lint.baseline.json` (toolchain skill, `references/lint-baseline.md`).
- **Folders named** (`pkg-doctor check tools/x`): the debt line covers those folders only.
- **Output:** `pkg-doctor: ok; legacy: 136 baselined in 94 workspaces; 4 rule(s) off (64
  finding(s))`, or the new findings and the same clauses after the counts.

Tests: `tests/loose.test.ts` (strict unchanged, `off` with and without a reason, `fix` and `off`,
init, a new workspace fails, tighten and never add), `tests/deno.test.ts`, the `baseline` and
`--config` run in `tests/cli.test.ts`.
