# Running code-rules

`code-rules [root]`: checks the repo at `root`, or the directory it runs in (yarn runs bins from
the repo root; customers reach this file through a link, so its own location means nothing).
`--help` and `--version` work as usual (cli-feature skill).

- **stdout:** `code rules: ok`, or each finding (`formatViolations`, errors first) and a summary
  line: `code rules: <n> error(s), <m> warning(s). See the code-organization skill.`
- **Exit codes:** 0 no errors (warnings are fine), 1 at least one error, 2 usage: an unknown
  flag, more than one root, a root that does not exist (`code-rules: no such folder: <root>`).

`src/cli.ts` is the entry (gunshi, one command); `src/commands/check.ts` prints and sets the
exit code. Tests: `tests/cli.test.ts`, in-process with the root passed as an argument.
