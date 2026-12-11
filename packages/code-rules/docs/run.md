# Running code-rules

The repo is `root`, or the directory it runs in (yarn runs bins from the repo root; customers
reach this file through a link, so its own location means nothing). `--help` and `--version` work
as usual (cli-feature skill).

| Command                                                   | What it does                                        |
| --------------------------------------------------------- | --------------------------------------------------- |
| `code-rules [check] [root] [--changed <ref> \| --staged]` | the check; no command means check                   |
| `code-rules baseline [root]`                              | tighten the baseline: lower line counts, drop what was fixed, never add |
| `code-rules baseline --init [--ticket <id>] [--force]`    | record today's findings as the debt (refuses an existing baseline without `--force`) |
| `code-rules baseline --adopt <rule> [--ticket <id>]`      | add a new pattern rule's findings to the baseline, once, raising the ceiling by that many ([patterns.md](patterns.md)) |

`--config <file>` on both reads `code-rules.json` from there, with the baseline beside it
([loose-mode.md](loose-mode.md)).

- **stdout:** `code rules: ok`, or each finding (`formatViolations`, errors first) and a summary
  line: `code rules: <n> error(s), <m> warning(s). See the code-organization skill.` Loose mode
  adds clauses before the full stop: `legacy: <n> baselined in <m> files`, `<r> rule(s) off`,
  `<k> changed file(s)`. `baseline` prints one line: what it wrote or that it is already tight.
- **stderr:** `code-rules: <why>` for usage and failure messages.
- **Exit codes:** 0 no errors (warnings are fine), 1 at least one error, or `baseline` could not
  write (one exists, none to tighten, a broken pattern rule, an `--adopt` of a built-in or
  already-held rule); 2 usage: an unknown flag, more than one root, a root
  that does not exist (`code-rules: no such folder: <root>`), a `--config` that does not exist, a
  ref git does not know.

`src/cli.ts` is the entry (gunshi routes); `src/commands/check.ts` and `baseline.ts` print and set
the exit code; `args.ts` holds the arguments they share. Tests: `tests/cli.test.ts`, in-process
with the root passed as an argument.
