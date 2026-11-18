# Scope and enforcement

This reference owns **scope boundaries, `code-rules` checks, exemptions, and legacy-debt
ratchets** for [code-organization](../SKILL.md). It exists so enforcement rules and ratchet
mechanics stay out of the main organization path, and it teaches which code is checked, how
`code-rules` runs, how to record exemptions, and how to burn down a baseline. Read this when
configuring `code-rules`, adding a size exemption, or working in a baselined file; read
[split-file](../../split-file/SKILL.md) when splitting a baselined or oversized file.

## Scope

- Rules apply to `apps/`, `packages/`, `tools/`, tests included.
- Research code (`.devnotes/projects/`) and scratch are exempt; research code meets the rules when
  it is promoted into a package.
- Production code reads only from its own inputs, not from scratch or `.devnotes/`, so it works in
  a fresh clone.
- Root config files are not checked; keep them short anyway.

## `code-rules` checks

Where the repo has a rules check (`code-rules`, linked from `vibes-repo`: file size, import
boundaries, dependency direction, re-exports, bucket names, ownership map, main guards), it runs in
`yarn check`. Without one, these are review questions. Fix a new warning on a file you touched or
say why.

## Size exemptions

A long file with a reason gets an exemption in `code-rules.json`, with a `max` above its current
size:

```json
{
  "sizeExemptions": {
    "tools/x/run.py": { "max": 1000, "reason": "split scheduled: <ticket>" }
  }
}
```

## Legacy debt and ratchets

- **Legacy debt only shrinks.** A repo onboarded with a baseline (`code-rules.baseline.json`) counts
  its old findings and fails new ones: a baselined file may shrink but not grow, and a new file or
  a new deep import is on policy.
- **Burn it down by touch:** when you work in a baselined file, leave it smaller (pull out the
  piece you came for using `split-file`), and when the summary says the baseline can tighten, run
  `code-rules baseline` at the finish and commit it.
- **Never re-init to make room;** a renamed file is new, so split it rather than move it whole.
- **Intentional off-rules:** a rule a repo keeps off on purpose has an `off` entry with a reason and
  a ticket: a boundary, not debt, turned back on when the ticket closes.
- **Domain guard tests:** the same ratchet works for one domain's own rule—a guard test whose
  allowlist only shrinks (a `MAX_ENTRIES` that is never raised).
