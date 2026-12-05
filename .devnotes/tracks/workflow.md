# Track: workflow

**Purpose:** how work moves from ticket to final report, for one owner and many agents.
**Status:** active.

## Scope

The `work-loop` and `commit-everything` skills, the devnotes conventions and GitHub mode. Not here:
how code is laid out ([standards](standards.md)); per-repo protocols (each customer's `AGENTS.md`).

## Now

- Skills drafted 2026-11-06 and in use at football-scans
  ([261106-adoption-football-scans](../tickets/closed/261106-adoption-football-scans.md)).
- Delegation model (owner, 2026-11-06): ceremony goes to cheaper agents. Commits to Haiku
  (`commit-everything`), board and ticket upkeep to Sonnet (`board-upkeep`, new); the working agent
  stays on the work. See the `work-loop` "Delegate the ceremony" section and
  [field notes](../../docs/field-notes.md).
- Tone pass on `code-organization` and `toolchain` done 2026-11-06
  ([261106-workflow-skill-tone-pass](../tickets/closed/261106-workflow-skill-tone-pass.md)).
- Opt-in diagnostic turn (work-loop step 8, `references/diagnostics.md`), on in football-scans
  and text-geometry. Narrowed 2026-11-06: reports only when a skill got in the way, none from
  commit or board passes; `.devnotes/reports/` holds only open reports, deleted once handled
  ([261106-workflow-diagnostics-triage](../tickets/closed/261106-workflow-diagnostics-triage.md)).
- stock-vibes' GitHub flow is parked ([261106-adoption-stock-vibes](../tickets/closed/261106-adoption-stock-vibes.md)); the repo survey is decided and ticketed.
- Git practices closed 2026-12-04: the whole burndown landed (ceremony lock, history-only versioning, GitHub Releases, worker plumbing, shared-tree holds, `vibes:upgrade`, local-only mode, App token gate with `main` rulesets, flow 0.20.1 merge-after-CI fix, publish adapters). Follow-ups stay open with parked boxes: [Dependabot trial](../tickets/open/261204-repo-vibes-upgrade.md), [local-only customer run](../tickets/open/261204-flow-local-only-mode.md), [Cargo and links adapters](../tickets/open/261204-publish-language-adapters.md); tecmo postponed ([261204-workflow-git-practices](../tickets/closed/261204-workflow-git-practices.md), [project 08](../projects/08-git-practices/README.md)).

## Proven, not yet integrated

None yet.

## Backlog

- GitHub mode refined from stock-vibes' practice
  ([261106-adoption-stock-vibes](../tickets/closed/261106-adoption-stock-vibes.md)).
- Ideas worth borrowing from tone-studio (`work-session` scoped sessions, `spike-workflow`)
  ([261106-adoption-survey](../tickets/closed/261106-adoption-survey.md)).
