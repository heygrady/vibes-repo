---
repo: text-geometry
skills: [work-loop, toolchain, publish, package-create, package-doctor]
agent: claude-opus-5-5 (low), working agent
date: 2026-11-06
---

Adopt the standard in text-geometry, make it the repo template (docs/adopting.md), add
`pkg-doctor new --dry-run`/`--list`, run the first practice publish.

## Helped

- football-scans as the worked example: copying its `package.json` scripts, `vite.config.ts`,
  `tsconfig*.json`, `deno.json` and pytest block got text-geometry green on the first `yarn check`.
- adopting.md's "link a package with its dependencies" note: all four links worked first time.
- The publish skill's happy path was exact: status, version, release, in that order, no surprises
  in the commands themselves.

## Friction

- Upgrading Vite+ 0.3 -> 1.1 is not mentioned anywhere; I did it because football-scans is on
  1.1 and the skill says tests import `vite-plus/test`. It just worked, but a template adoption
  should say "match the customer's Vite+ to the standard's".
- `astro check` cannot run on TypeScript 7 (no programmatic API); toolchain says nothing about
  Astro. Kept `astro sync && tsc --noEmit`.
- vibes-repo AGENTS.md says sweep the reports before your own task; with a scoped brief and 12
  unread reports I skipped it. The rule and a delegated task brief pull in different directions.

## Wrong or out of date

- `packages/publish` wrote the CHANGELOG date in UTC (`toISOString`): "2026-11-07" at 23:19 local.
  Fixed (local date).
- The version step did not write a node package's `deno.json` version, so Deno and Node
  disagreed after the bump. Fixed.
- pkg-doctor CLI: `paths` treated every flag as taking a value, so `new --dry-run ts x` would
  drop `ts`. Fixed with the new flags.
- code-rules: with no ownership doc the hint named `docs/code-organization.md`, a file to invent.
  Now `AGENTS.md`.

## Suggested polish

- toolchain: one line on Astro (own `tsconfig.json`, `astro check` waits on TS 7's API).
- vibes-repo AGENTS.md: "Sweep the reports" could say "unless your brief is scoped to another
  task; then leave them for the next vibes-repo session".
- publish skill: say that `status` counts commits "since the start" for a package with no tag,
  including bootstrap commits that touched its folder (`feat(repo)` landed in example-ts's
  CHANGELOG); expected, but surprising the first time.

## Addressed

- 2026-11-06: commit-everything step 6 now commits with `-- <paths>`, so another agent's staged files stay out (the 08e826f mix). The skipped report sweep was fine for a scoped task. `astro check` on TS 7 noted, no change.
