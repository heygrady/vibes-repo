import { spawnSync } from "node:child_process";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { repo } from "../fixtures.ts";

const pkg = (name: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ name, version: "0.2.0", private: true, type: "module", ...extra }, null, 2);

const pyproject = (name: string) =>
  `[project]\nname = "${name}"\nversion = "0.2.0"\nrequires-python = ">=3.12"\ndependencies = []\n`;

/** A miniature vibes-repo-example: the six examples, the root registrations, history to reset. */
export const TEMPLATE_FILES: Record<string, string> = {
  "vibes.json": `${JSON.stringify({
    kind: "template",
    visibility: "private",
    publish: { strategy: "tags", push: false },
    apps: {
      "apps/example-app": { host: "none" },
      "apps/example-api": { host: "none" },
    },
    environments: { local: {}, ci: {}, app: {} },
  })}\n`,
  "package.json": `${JSON.stringify(
    {
      name: "tpl-geo",
      version: "0.0.0",
      private: true,
      workspaces: ["apps/*", "packages/*", "tools/*"],
      scripts: {
        check: "yarn check:ts && yarn check:workspaces && yarn check:rules",
        "check:workspaces": "yarn workspaces foreach -A --exclude . run check",
        test: "yarn test:ts && yarn test:py",
        "test:ts": "vp test",
        "test:py": "uv run pytest",
        "test:e2e": "yarn workspaces foreach -A --exclude . run test:e2e",
        build: "yarn workspaces foreach -Apt --exclude . run build",
        dev: 'concurrently -n ts,py "yarn dev:ts" "yarn dev:py"',
        "dev:ts": "yarn workspaces foreach -Api --exclude . run dev",
        "dev:py": "uv run --package example-api uvicorn example_api.main:app --reload",
      },
      devDependencies: { "@tpl-geo/example-cli-ts": "workspace:*", concurrently: "^9" },
    },
    null,
    2,
  )}\n`,
  "pyproject.toml": `[project]
name = "tpl-geo"
version = "0.0.0"
description = "Workspace root for the tpl-geo monorepo template"
requires-python = ">=3.12"
dependencies = ["example-api", "example-cli-py", "example-py"]

[tool.uv.workspace]
members = ["apps/example-api", "packages/example-py", "tools/example-cli-py"]

[tool.uv.sources]
example-api = { workspace = true }
example-py = { workspace = true }
example-cli-py = { workspace = true }

[dependency-groups]
dev = ["pytest>=8.0.0", "httpx>=0.28.0"]

[tool.pytest.ini_options]
# fastapi.testclient still imports httpx through starlette.
filterwarnings = ["ignore:Using \`httpx\` with \`starlette.testclient\`"]
`,
  ".yarnrc.yml": `nodeLinker: node-modules

packageExtensions:
  "@astrojs/check@*":
    peerDependencies:
      typescript: "*"

yarnPath: .yarn/releases/yarn.cjs
`,
  "AGENTS.md": `# tpl-geo

The repo template, with six examples.
Start new repos from it.

## Packages

| Workspace              | Owns       | May depend on |
| ---------------------- | ---------- | ------------- |
| \`packages/example-ts\`  | TS lib     | —             |
| \`packages/example-py\`  | Py lib     | —             |
| \`apps/example-app\`     | Astro      | example-ts    |
| \`apps/example-api\`     | FastAPI    | example-py    |
| \`tools/example-cli-ts\` | TS CLI     | example-ts    |
| \`tools/example-cli-py\` | Py CLI     | example-py    |

## Toolchain

- The Astro app has its own check script, which
  \`yarn check:workspaces\` runs.
- Node 24.

## Commands

| Command      | What it does                                         |
| ------------ | ---------------------------------------------------- |
| \`yarn check\` | the gate: vp check, ruff, the app's check, code-rules |
| \`yarn dev\`   | the Astro dev server and the FastAPI app (port 8000)  |

Each has parts (\`yarn test:py\`, \`yarn check:ts\`, \`yarn dev:py\`). One app:
\`yarn workspace x run dev\`, or \`yarn dev:py\` for
the API. The person runs \`yarn dev\`, or one
app's, in a terminal.

**The operator owns the dev servers.** The person running the session runs \`yarn dev\`, or one
app's, in their own terminal. Prove behavior with tests (Playwright e2e for the site).

## Rules

- **Template changes reach new repos only.**

## Not Claude?

Other agents.
`,
  "README.md": `# tpl-geo

The template new repos start from.

\`\`\`text
apps/
  example-app/     Astro app
  example-api/     FastAPI app
packages/
  example-ts/      TS library
  example-py/      Python library
tools/
  example-cli-ts/  TS CLI
  example-cli-py/  Python CLI
.devnotes/         board
\`\`\`
`,
  ".devnotes/README.md":
    "# Devnotes\n\nLayout.\n\nA repo started from this template empties the board.\n\n## Ticket ids\n",
  ".devnotes/board.md":
    "# Board\n\n**Now:** the template.\n\n**Running:** a job.\n\n## repo\n\n| Ticket | Summary |\n| ------ | ------- |\n| [x](tickets/open/x.md) | old work |\n",
  ".devnotes/tracks/repo.md":
    "# Track: repo\n\n## Now\n\n- Template work.\n  Still the template.\n\n## Backlog\n\n- None.\n",
  ".gitignore": "node_modules/\n.local/",
  ".devnotes/tickets/open/x.md": "# x\n",
  ".devnotes/tickets/closed/y.md": "# y\n",
  ".devnotes/log/2026-11-06.md": "- a day\n",
  ".devnotes/projects/01-setup/README.md": "# setup\n",
  ".changeset/README.md": "# Changesets\n",
  ".changeset/config.json": "{}\n",
  ".changeset/example-cli-ts.md": '---\n"@tpl-geo/example-cli-ts": minor\n---\n',
  ".changeset/python/example-cli-py.md": '---\n"example-cli-py": minor\n---\n',
  "packages/example-ts/package.json": pkg("@tpl-geo/example-ts"),
  "packages/example-ts/CHANGELOG.md": "# @tpl-geo/example-ts\n",
  "packages/example-py/pyproject.toml": pyproject("example-py"),
  "packages/example-py/CHANGELOG.md": "# example-py\n",
  "apps/example-app/package.json": pkg("@tpl-geo/example-app", {
    scripts: {
      dev: "astro dev",
      build: "astro build",
      check: "astro sync",
      "test:e2e": "playwright test",
    },
    dependencies: { "@tpl-geo/example-ts": "workspace:*" },
  }),
  "apps/example-app/src/summary.ts": 'import { measureText } from "@tpl-geo/example-ts";\n',
  "apps/example-api/pyproject.toml": pyproject("example-api"),
  "apps/example-api/src/example_api/main.py": 'SERVICE = "tpl-geo-api"\n',
  "tools/example-cli-ts/package.json": pkg("@tpl-geo/example-cli-ts", {
    dependencies: { "@tpl-geo/example-ts": "workspace:*" },
  }),
  "tools/example-cli-py/pyproject.toml": pyproject("example-cli-py"),
};

function git(cwd: string, ...args: string[]): string {
  const done = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  if (done.status !== 0) throw new Error(done.stderr);
  return done.stdout;
}

/** The fixture template as a committed git repo, with a skill link like the real one's. */
export function templateRepo(extra: Record<string, string> = {}): string {
  const root = repo({ ...TEMPLATE_FILES, ...extra });
  symlinkSync("/nowhere/skills/work-loop", join(root, "work-loop-link"));
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init");
  return root;
}

/** `git status --short` of a repo: empty when nothing changed. */
export function status(root: string): string {
  return git(root, "status", "--short");
}
