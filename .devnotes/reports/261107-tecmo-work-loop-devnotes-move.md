---
repo: tecmo-super-bowl
skills: [work-loop, commit-everything]
agent: claude-opus-5-5 (default effort), working agent
date: 2026-11-07
---

Onboarding tecmo steps 1-3: skills linked, devnotes moved from `.devnotes/agents/` onto the
standard layout, AGENTS.md merged.

## Wrong or out of date

- `skills/work-loop/references/devnotes.md`: "a repo with an older system ... keeps it and
  declares the paths there". `docs/adopting.md` step 3 ("An existing system can stay as it is")
  and Legacy step 1 ("an existing layout is declared in `.devnotes/README.md`, not moved") say
  the same. The owner's call for tecmo (2026-11-07) was to move it: "let's not make
  compromises". Suggest: "move it to the standard layout as a repo job; declaring the old
  paths is the fallback when a move would break frozen records". tecmo moved 1,100 files in
  two green passes, about 15 minutes.

## Friction

- No guidance on what a move must not rewrite. tecmo hashes some files that name devnotes
  paths (span-link policy JSON sha256'd into provenance; reviewer guides read as prompts), so
  a blanket path rewrite would have changed recorded hashes. I skipped every JSON record except
  `deno.json` and every `.devnotes` file production code reads. That rule would help in
  `docs/adopting.md` or `code-organization` (Moving code).
- The standard layout has no home for primers (procedures for recurring agent jobs), agent
  reports, proof receipts or retired-session history; I declared `primers/`, `reports/`,
  `history/` and `notes/` in tecmo's README. The survey's idea 22 (primers beside the skills)
  never landed in `docs/adopting.md`.
- The standard ticket template has `open | closed | parked`; tecmo's 700 tickets carry
  `done`, `dropped`, `superseded`, `in-progress`, `review`. I left history as it is and
  declared that the folder decides. board-upkeep could say what to do with old statuses.
- commit-everything step 2 and 3 assume `yarn format`/`yarn check`; a Deno-only customer needs
  the commands in the brief (fine with the "repo's command" wording, but the Haiku pass hit
  zsh `mapfile` before finding its feet).
