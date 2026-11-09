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
