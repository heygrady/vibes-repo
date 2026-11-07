# publish skill notes (football-scans first release)
- Skill says "one chore(version) commit"; `vibes-publish version` made eight, one per package (chore(version): <folder>@<ver>). Skill wording should say per package.
- Skill does not mention privatePackages tag setting; had to know `.changeset/config.json` `tag: true` (worked, corpus got a tag).
- `yarn test:slow packages/<pkg>` does not filter by path; runs all slow tests.
- Version step needs a clean tree, so the config change and REPO JOB log line had to be committed first.
