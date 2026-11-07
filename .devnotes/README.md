# Devnotes

How work on vibes-repo is tracked. Conventions: [skills/work-loop/references/devnotes.md](../skills/work-loop/references/devnotes.md).

| Track                            | Purpose                                                    | Status |
| -------------------------------- | ---------------------------------------------------------- | ------ |
| [workflow](tracks/workflow.md)   | The work loop, approval model, commit pass, GitHub mode    | active |
| [standards](tracks/standards.md) | Code organization, toolchain, shared packages and checks   | active |
| [adoption](tracks/adoption.md)   | Customer repos: linking, AGENTS.md shape, feedback         | active |

Ticket ids are `YYMMDD-<track>-<slug>`; one log file per day in `log/`.

Diagnostic reports from customer repos land in `reports/` (`skills/work-loop/references/diagnostics.md`):
one file per task. **They are only worth filing if they get used:** any agent starting work in
vibes-repo first sweeps the reports with no `## Addressed` section (`grep -L "## Addressed"
.devnotes/reports/*.md`): apply the small fixes to the skills, ticket the bigger ones, and add an
`## Addressed` line to each report saying what changed (or "no change, because ..."). A theme seen
in two or more reports goes in `docs/field-notes.md`.
