# code-rules: flag a CLI entry module without a main guard

Importing a CLI entry that has no `import.meta.main` (TS) or `if __name__ == "__main__"` (Python)
guard runs its work on import; a load check once did that and overwrote archive data. The
standard now requires the guard (`cli-feature`, `code-organization` "Moving code").

Done when: code-rules warns on a `bin` or `[project.scripts]` entry file with no guard, with a
test, and the rule is named in `code-organization`.
