# commit-everything vs push in GitHub-mode repos (football-scans, 2026-11-21)

- Friction: the commit-everything skill tells the Haiku delegate never to run `git push`, but the
  football-scans AGENTS.md and the owner's memory say every commit pass ends with
  `git push origin HEAD --follow-tags`. One delegate ran `vibes-flow --apply --no-push` and then
  pushed by hand, and it flagged the conflict.
- Also seen: a commit pass that runs while a worker is mid-edit commits a half-written file (an
  IndentationError in a splitter module, fixed by the worker's next save). The skill could say to
  skip, or hold, files a declared in-flight worker is editing, or to re-run the gates after the
  worker's turn.
- Ask: let the skill read the repo's push opt-in (AGENTS.md "Finish with git push ...") and push
  when it is set.
