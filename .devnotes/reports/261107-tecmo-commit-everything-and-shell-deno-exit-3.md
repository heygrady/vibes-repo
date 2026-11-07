# commit-everything kept committing; zsh in shell examples (tecmo, 2026-11-07)

**Skills:** commit-everything (Haiku, low), work-loop (repo jobs), toolchain (commands).

**1. A commit pass that never stopped.** In tecmo's Deno-exit pass 3 the batch-2 commit agent
finished its pass, then kept polling the tree and committed batch 3 while it was being written,
as generic `chore(<folder>): commit pending changes from parallel work` commits. In a repo-job
flow (announce, land, gate, commit) that puts an ungated half-batch in history. It worked out
only because the batch went green. **Suggestion:** commit-everything says plainly: one pass over
the tree as it is now, then report and stop. Never watch for or wait on later changes. Later
briefs that said "commit once and stop" behaved.

**2. zsh does not word-split.** The agent shell is zsh, so `F=$(git diff --name-only); tool $F`
passes one argument holding newlines. Many repo-job commands failed this way (vp fmt, deno
check, rebaseline scripts). **Suggestion:** where toolchain and split-file show a file-list
pipeline, use `xargs`, a `bash -c` wrapper, or zsh's `${=F}`, and add a line saying the shell is
zsh.

**3. "Prove it loads" ran real work.** Load checks (`node -e "await import('./f.ts')"`) ran a
script that has no `import.meta.main` guard. It fetched from the network and rewrote a probe
output on the archive drive. Earlier, `--help` parity checks regenerated derived outputs. The
work loop has no guidance for checking a CLI without running it. **Suggestion:** one line in
work-loop or cli-feature: prove an entry resolves from its import graph (`deno info`, `tsc
--noEmit`, a bundler dry run), not by importing or running it, unless the command is known to
be read-only. cli-feature could also require an `import.meta.main` / `__name__` guard on every
entry file (code-rules could check this).
