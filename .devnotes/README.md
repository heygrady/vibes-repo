# Devnotes

How work on vibes-repo is tracked. Conventions: [skills/work-loop/references/devnotes.md](../skills/work-loop/references/devnotes.md).

| Track                            | Purpose                                                    | Status |
| -------------------------------- | ---------------------------------------------------------- | ------ |
| [workflow](tracks/workflow.md)   | The work loop, approval model, commit pass, GitHub mode    | active |
| [standards](tracks/standards.md) | Code organization, toolchain, shared packages and checks   | active |
| [adoption](tracks/adoption.md)   | Customer repos: linking, AGENTS.md shape, feedback         | active |

Ticket ids are `YYMMDD-<track>-<slug>`; one log file per day in `log/`.

Diagnostic reports from customer repos land in `reports/`, one file per report, written only when
a skill got in an agent's way (`skills/work-loop/references/diagnostics.md`). **The folder holds
only open reports.** An agent about to change a skill reads the reports that name it first; when
the folder passes about ten files, the next session here triages it. Each report is fixed (the
skill changed), ticketed (the ticket states the finding), folded into `docs/field-notes.md` (a
theme seen twice or more) or closed with no change, and then deleted in the same pass, with the
log line saying which. Git history keeps it; there is no archive. A session triaging the folder
claims it first with a line in today's log (`- SWEEP: reports, HH:MM.`), as for a repo job, so
two sessions do not sweep at once.
