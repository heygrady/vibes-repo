# What agy keeps

- **Global rules load into every call**, label jobs too: `~/.gemini/GEMINI.md` (where
  "Gemini Added Memories" are saved), `~/.gemini/AGENTS.md`, `~/.gemini/config/GEMINI.md` and
  `AGENTS.md`. A memory from another project in there is a machine misconfiguration (owner,
  2026-11-07: "we need to manage that file for our purposes"). The policy:
  - the always-on global files stay **empty**; back one up (`GEMINI.md.<date>.bak`) before
    emptying it;
  - memories move to **modular rules**, `~/.gemini/config/rules/<name>.md` with frontmatter
    `trigger: model_decision` and a `description` naming the project they are for: agy injects
    only the path and description, and the model reads the file only when its work matches;
  - a job's own instructions travel in its prompt, never in a global file;
  - the smoke checks the global files are empty and flags any that are not. An agy memory
    saved later lands in `GEMINI.md` again, so the check runs before each run, not once.
- Every call is saved under `~/.gemini/antigravity-cli/` (`conversations/`, `brain/`,
  `implicit/`), packet text and pictures included. It is agy's own history, not ours: never treat
  it as storage, never delete it without the owner's word, and keep packets free of anything
  that should not sit there (credentials, other people's private data).
- The user's `settings.json` (`trustedWorkspaces`, `permissions`, `toolPermission`) is for
  interactive work. Jobs override it per call and never write to it.
- **A workspace agent does not restrict print mode.** `.agents/agents/<name>.md` with
  `tools: [view_file]` and `--agent <name>` is selected, but the model still had every tool (it
  called `manage_task`; the audit caught it, 2026-11-07). Restrict with `--settings` denies and
  the audit, not an agent file.

## Measured bound (2026-11-11, agy 1.5.5)

`~/.gemini/antigravity-cli` held 4.4 GB: `conversations/` 3.0 GB in exactly 500
`<conversation-id>.db` files, and `brain/` 1.3 GB in exactly 500 matching folders, plus
`conversation_summaries.db`, `history.jsonl` and `cache/last_conversations.json`. The oldest
conversation was 2 days old despite months of use, and 87 were made that day, yet the count
stayed at 500. agy appears to keep a rolling 500 (undocumented in its changelog), so the store
is bounded at about 9 MB × 500, not a growing leak. Do not delete conversation files by hand:
the indexes go stale, and the changelog records bugs around deleted conversations. The
supported delete is F4 in `/resume` (interactive only; agy has no CLI delete and no
`--ephemeral`). **After each agy update**, recheck with `ls ~/.gemini/antigravity-cli/conversations | wc -l`.
A count above 500 means the cap is gone; then run the F4 diff experiment
(`.operator` notes, 2026-11-11) with the owner present.
