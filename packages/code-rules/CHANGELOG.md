# @heygrady/code-rules

## 0.7.1 (2026-12-10)

### Performance

- perf(code-rules): globs compile once, comments strip once per file, lines by index (686f1ea)

## 0.7.0 (2026-12-10)

### Features

- feat(code-rules): add declarative pattern rules and baseline --adopt (0566365)

## 0.6.0 (2026-12-10)

### Features

- feat(code-rules): test-sys-path, an error when python test code edits sys.path (70c54c6)

## 0.5.0 (2026-12-10)

### Features

- feat(code-rules): python packages declare public modules in [tool.vibes] exports (d830a6b)

## 0.4.2 (2026-12-10)

### Fixes

- fix(code-rules): read package.json exports as the public surface (f166c20)

## 0.4.1 (2026-11-13)

### Fixes

- fix(repo): add the per-package test temp helper files (3c8b60d)
- fix(code-rules): make test temp folders through a helper that removes them (5b72be7)

## 0.4.0 (2026-11-09)

### Features

- feat(code-rules): main-guard keys on the recorded kind (a10da89)

## 0.3.0 (2026-11-09)

### Features

- feat(code-rules): fan-out rule for a runner called by its own name (a21df2f)

## 0.2.0 (2026-11-09)

### Features

- feat(code-rules): warn on a CLI entry with no main guard (66d0a12)

## 0.1.0 (2026-11-07)

### Features

- feat(code-rules): add links rule for cross-repo references (ad1d7ed)
- feat(code-rules): check root script fan-out (e545f52)
- feat(code-rules): check root scripts against the contract (4977d04)
- feat(code-rules): add the agents-md rule (bbdce06)
- feat(code-rules): add loose-mode baseline, off entries and changed-file runs (beafbe5)
- feat(code-rules): report folder rules from the folders module (0f6912b)
- feat(code-rules): add the cli command modules and their tests (aade524)
- feat(code-rules): add the code-organization rules checker (a30a264)

### Fixes

- fix(code-rules): accept release:destinations as a contract script (a10c39f)
- fix(code-rules): allow imports and name lists in entry files (a3ab4dd)
- fix(publish): date CHANGELOG in local time and write deno.json version (08e826f)
