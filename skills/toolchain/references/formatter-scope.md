# What `vp fmt` and `vp lint` reach

This document owns **formatter and linter scope**: what `vite.config.ts` excludes from `vp fmt`
and `vp lint` so unscoped runs and commit hooks do not rewrite linked skills, generated data JSON,
or captured fixtures. It exists because a whole-tree format or lint can silently rewrite
files that are not ours to rewrite.

- **Root scripts (`fmt`, `fmt:check`, `lint`, `check`):** read [commands.md](commands.md) when
  you need the standard root commands or package scripts.
- **Whole-tree reformat:** read [reformat.md](reformat.md) when running a repo-wide reformat job.
- **Lint baselines:** read [lint-baseline.md](lint-baseline.md) when baselining existing lint
  findings.
- **Toolchain overview:** read [../SKILL.md](../SKILL.md) when you need the full monorepo setup.

Unscoped, `vp fmt` and `vp lint` walk the whole repo minus `.gitignore`, and a path or glob named
on the command line (an agent's `vp fmt '**/*.md'`, a hook's staged list) reaches through symlinks.
So the root `vite.config.ts` says what they never touch, rather than every script naming its
folders:

```ts
const ignored = [
  "**/node_modules/**",
  "**/.yarn/**",
  "**/.venv/**",
  "**/dist/**",
  "**/.astro/**",
  ".local/**",
  ".archive/**",
  // Skill links into vibes-repo (repo-create `references/adopting.md`): another repo's
  // files, never formatted from here.
  ".agents/**",
  ".claude/**",
];

export default defineConfig({
  fmt: {
    // Devnotes prose is written by hand. Data JSON is written by code (JSON.stringify,
    // json.dump, the baselines), so formatting it would churn every regeneration: only the
    // manifests are formatted.
    ignorePatterns: [
      ...ignored,
      ".devnotes/**",
      "**/*.json",
      "!**/package.json",
      "!**/tsconfig*.json",
      "!**/deno.json",
    ],
    // printWidth, semi, singleQuote, sortPackageJson...
  },
  lint: { ignorePatterns: ignored /* plugins, rules, options, overrides... */ },
});
```

- **`.agents/**` and `.claude/**`** are always in: they hold the skill links, and a format through
  them rewrites vibes-repo's files from a customer repo. Repo-only skills there are prose, formatted
  by hand like the linked ones.
- **Data JSON** is anything a program writes (`JSON.stringify(x, null, 2)`, `json.dump(indent=2)`,
  `code-rules.baseline.json`): oxfmt collapses short arrays, so each regeneration would churn (e.g.
  +17k/-56k lines in `example-legacy`). Hand-written config JSON beside it (`code-rules.json`,
  `vibes-hooks.json`) is left as written too; that costs nothing.
- **Captured bytes** (`**/fixtures/**` of scraped HTML or recorded JSON) and folders that are not
  code (an experiments tree, an archived `docs/`) are added per repo, with a comment.
- The scripts stay unscoped (`vp check --fix`, `vp lint`); scoping them to `apps packages tools`
  also works, but the root config files then go unformatted and a new top-level folder is missed.
- Ignored paths stay ignored when named: `vp fmt .agents/x.md` formats nothing ("all matched files
  may have been excluded"), and the hooks pass `--no-error-on-unmatched-pattern`.
