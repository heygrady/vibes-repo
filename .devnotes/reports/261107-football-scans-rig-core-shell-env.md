# rig-core model shell: hand-rolled environment check (football-scans session, 2026-11-07)

- **Skill:** cli-feature / toolchain (vibes-config), seen from vibes-model's rig-core.
- **What happened:** I wrote rig-core's model shell with its own `RIG_ENV` variable and a
  hand-rolled class check. pkg-doctor caught only the missing `vibes.json`, at commit time; the
  "use the helper, never a hand-rolled check" rule is in cli-feature, which I had not loaded
  because the task read as model-package work.
- **Fix made:** vibes-model now has `vibes.json` (library; local, agent, ci), links
  `@heygrady/vibes-config`, and rig-core depends on `vibes-config-py` by path; the shell calls
  `guard`/`decide` (`--env`, `VIBES_ENV`).
- **Done:** model-package's service-and-environments reference now points at `guard`.
- **Suggestion:** code-rules could flag an `os.environ.get("*_ENV")` beside the class names as a
  hand-rolled environment check.
