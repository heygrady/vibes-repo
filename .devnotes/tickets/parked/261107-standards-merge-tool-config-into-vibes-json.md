---
title: "Merge pkg-doctor and code-rules config into vibes.json sections (parked)"
status: parked
track: standards
created: 2026-11-07
links:
  - .devnotes/tickets/closed/261107-standards-environments-and-vibes-config.md
---

Owner (2026-11-07) asked whether to fold `pkg-doctor.json` and `code-rules.json` into `vibes.json`,
in Vite+'s style (one config file, a section per tool, like `vite.config.ts` holds `lint`, `fmt`,
`test`). Parked on the coordinating session's review: a small win, not worth the churn now.

## The shape, if picked up

- Hand-written settings become sections: `pkgDoctor` (off list, dependency exceptions, loose
  mode) and `codeRules` (off list, limits). Each tool reads its section through `vibes-config`.
- Generated baselines stay separate files (`code-rules`, `pkg-doctor`, `vp-lint.baseline.json`);
  the section names their path.
- Stays JSON with `$schema`, not a `vibes.config.ts`: the Python reader (`vibes-config-py`) must
  read it without Node.
- A one-time `pkg-doctor` step moves old files into `vibes.json` and deletes them.

## Why parked

- Gain: two fewer files per repo, one place to look. Small: the tool files are short and named
  for their tool, and no agent has been seen confused by them.
- Cost: both tools, the schema, docs and every adopted repo change at once.
- A hotter file: `vibes.json` changes rarely (repo decisions); rule-off lists and exceptions
  change often, by many agents on a hot branch.
- A blurrier line: `vibes.json` is what the repo is and how it ships; the tool files are how its
  lint is tuned.

## Unpark when

- a third tool config appears, or
- the remaining repos (hexagonoids, neat-js, blog, stock-vibes, vibes-model) adopt and their
  config is being written fresh anyway.

## Cheaper step now (not done yet)

`vibes.json` docs and pkg-doctor output name the tool config files, so an agent finds them from
either side.

## Log

- 2026-11-07: filed and parked.
