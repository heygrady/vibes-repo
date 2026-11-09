# code-rules: flag a CLI entry module without a main guard

Importing a CLI entry that has no `import.meta.main` (TS) or `if __name__ == "__main__"` (Python)
guard runs its work on import; a load check once did that and overwrote archive data. The
standard now requires the guard (`cli-feature`, `code-organization` "Moving code").

## Done when

- [x] code-rules warns on a `bin` or `[project.scripts]` entry file with no guard, with a test.
- [x] The rule is named in the skill that owns CLI entries (`cli-feature`, "The shape", the main-guard bullet; `code-organization` already points there).

## Log

- 2026-11-09: rule built: `main-guard` (warning) in packages/code-rules/src/rules/main-guard.ts, with tests/main-guard.test.ts; it checks `bin` files (string or map) for `import.meta.main` and `[project.scripts]` modules (src/ or flat layout) for `if __name__ == "__main__":`, comments not counting; it is in `RULES` so an `off` entry can name it, and in the README table. pkg-doctor's py-cli template now writes the guard (a create test runs the rule on both CLI templates). 
- 2026-11-09: named in `cli-feature` beside the main-guard rule. All boxes ticked; ready to close (the commit pass or board upkeep moves it).
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
