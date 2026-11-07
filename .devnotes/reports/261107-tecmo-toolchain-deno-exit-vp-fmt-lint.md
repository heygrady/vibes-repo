---
repo: tecmo-super-bowl
skills: [toolchain, commit-everything, work-loop]
agent: claude-opus-5-5 (low), working agent
date: 2026-11-07
---

tecmo deno-exit pass 2: TS format and lint moved from deno fmt/lint to vp fmt/vp lint, one
whole-tree reformat (e4208a13, 1,394 files) as a repo job.

## Friction

- **No lint baseline in loose mode.** code-rules and pkg-doctor have baselines; oxlint has none,
  and the toolchain skill does not say what a legacy repo does with hundreds of new `vp lint`
  findings. I generated `vp-lint.baseline.json` (one `{files, rules: {rule: "off"}}` override per
  rule, from `vp lint` output) and load it into `lint.overrides` in `vite.config.ts`. It works but
  is per-file, not per-finding, and nothing tightens it. A `code-rules`-style ratchet for oxlint
  findings (or a documented recipe) would make this the standard instead of a one-off.
- **A reformat breaks the code-rules baseline.** Prettier-style wrapping grew 250 baselined files
  past their recorded line counts (`file-size` errors) and pushed 20 more over the size lines.
  The only fix is `code-rules baseline --init --force`, which also re-records anything else
  that crept in. The loose-mode docs could name "after a whole-tree reformat" as a legitimate
  `--init --force` (or `baseline --grow-lines`) case.
- **commit-everything vs a repo-job reformat.** Its happy path formats first and splits by
  package; a reformat repo job needs "no formatter, `VIBES_HOOKS=off`, one `style(repo)` commit".
  I had to brief that by hand both times, and the Haiku agent flagged the conflict.

## Wrong or out of date

- toolchain `references/commands.md`: `"fmt:ts": "vp check --fix"`, `"lint:ts": "vp lint"` with
  no paths. In a repo with `.devnotes/projects/*/experiments/*.ts`, a `docs/` tree of markdown and
  `.agents/skills` linked from vibes-repo, unscoped `vp fmt` reformats docs and the linked skills
  (another repo's files) and `vp lint` fails on experiments. tecmo scopes to `apps packages tools`.
  Worth a line: ignore `.agents/**` and `.claude/**` in `fmt.ignorePatterns` by default, or scope.
- Default oxfmt formats data JSON (`JSON.stringify(x, null, 2)` / `json.dump(indent=2)` output),
  collapsing short arrays: in tecmo that alone was +17k/-56k lines, and every regeneration would
  churn again. tecmo ignores `**/*.json` and re-includes `package.json`, `deno.json`,
  `tsconfig*.json`. The skill's `vite.config.ts` example could carry that.

## Suggested polish

- toolchain, legacy Deno section: "deno lint reaches only workspace members; oxlint reaches every
  file, so expect findings deno never saw. Enable deno's recommended rules outside oxlint's
  correctness category (list) so nothing regresses; do not take unicorn/no-useless-spread's
  auto-fix on typed arrays (`[...u8.slice()]` → `u8.slice()` changes the type)."
