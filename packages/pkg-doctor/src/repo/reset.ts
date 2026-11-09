import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { edit } from "./prune.ts";

/** The placeholder the `repo-create` skill fills: what the new repo is. */
export const WHAT_IT_IS =
  "**To fill:** what this repo is and what it is for (`repo-create` skill).";

export interface ResetOptions {
  readonly date: string;
  readonly template: string;
  /** The template commit it started from. */
  readonly head: string;
  readonly remote?: string | undefined;
}

/** The text between a `## <heading>` line and the next heading, replaced. */
function replaceSection(text: string, heading: string, body: string): string {
  return text.replace(
    new RegExp(`(^## ${heading}\\n\\n)[\\s\\S]*?(?=\\n## |$(?![\\s\\S]))`, "m"),
    `$1${body}\n`,
  );
}

/** The first paragraph after the `# ` heading, replaced. */
function replaceIntro(text: string, intro: string): string {
  return text.replace(/^(# .*\n\n)(?:.+\n)+/, `$1${intro}\n`);
}

/** Empty the template's history: tickets, log, projects and the pending changesets. */
function emptyHistory(root: string): void {
  for (const dir of ["tickets", "log", "projects"])
    rmSync(join(root, ".devnotes", dir), { recursive: true, force: true });
  const changesets = join(root, ".changeset");
  if (!existsSync(changesets)) return;
  for (const entry of readdirSync(changesets, { recursive: true, encoding: "utf8" }))
    if (entry.endsWith(".md") && entry !== "README.md")
      rmSync(join(changesets, entry), { force: true });
  rmSync(join(changesets, "python"), { recursive: true, force: true });
}

/** Every workspace starts unpublished: no CHANGELOG, version 0.0.0 (the first publish makes 0.1.0). */
function resetVersions(root: string): void {
  for (const { dir } of findWorkspaceDirs(root)) {
    rmSync(join(root, dir, "CHANGELOG.md"), { force: true });
    edit(root, `${dir}/package.json`, (t) => t.replace(/"version": "[^"]*"/, '"version": "0.0.0"'));
    edit(root, `${dir}/pyproject.toml`, (t) =>
      t.replace(/^version = "[^"]*"/m, 'version = "0.0.0"'),
    );
  }
}

/** The board, the repo track's Now, and the template-only lines of AGENTS.md and README.md. */
function resetDocs(root: string, { date, template, head, remote }: ResetOptions): void {
  const started = `started from ${template} @ ${head} on ${date}; the kept examples are still the template's`;
  edit(root, ".devnotes/board.md", (t) =>
    t
      .replace(/^\*\*Now:\*\*.*$/m, `**Now:** ${started}.`)
      .replace(/^\*\*Running:\*\*.*$/m, "**Running:** nothing.")
      .replace(/^\*\*Waiting on the owner:\*\*.*$/m, "**Waiting on the owner:** nothing.")
      .replaceAll(/(^\| -[- |]*\n)(?:\|.*\n)+/gm, "$1"),
  );
  edit(root, ".devnotes/tracks/repo.md", (t) =>
    replaceSection(
      t,
      "Now",
      `- ${started[0]?.toUpperCase()}${started.slice(1)} (\`pkg-doctor new-repo\`).`,
    ),
  );
  edit(root, ".devnotes/README.md", (t) =>
    t.replace(/^A repo started from this template[\s\S]*?\n\n/m, ""),
  );
  const backup = remote
    ? `Pushed to \`${remote}\` as a backup (\`git push origin main --follow-tags\`).`
    : "No remote: nothing is pushed.";
  edit(root, "AGENTS.md", (t) =>
    replaceSection(
      replaceIntro(t, `${WHAT_IT_IS}\n${backup}`),
      "Rules",
      "- **To fill:** this repo's own rules and stop-list additions, or delete the section.",
    ),
  );
  edit(root, "README.md", (t) => replaceIntro(t, WHAT_IT_IS));
  edit(root, "pyproject.toml", (t) => t.replace(/^(description = ".*) template"/m, '$1"'));
}

/** Everything that belonged to the template's own life: history, versions, its self-description. */
/**
 * The template's vibes.json, made the new repo's: a library (the repo-create skill says to
 * change the kind), pushing only with a remote, and only the apps that were kept.
 */
function resetVibesConfig(root: string, { remote }: ResetOptions): void {
  edit(root, "vibes.json", (text) => {
    const config = JSON.parse(text) as {
      kind?: string;
      publish?: { push?: boolean };
      apps?: Record<string, unknown>;
      environments?: Record<string, unknown>;
    };
    config.kind = "library";
    config.publish = { ...config.publish, push: remote !== undefined };
    const apps = Object.fromEntries(
      Object.entries(config.apps ?? {}).filter(([dir]) => existsSync(join(root, dir))),
    );
    if (Object.keys(apps).length > 0) config.apps = apps;
    else {
      delete config.apps;
      if (config.environments) delete config.environments.app;
    }
    return `${JSON.stringify(config, null, 2)}\n`;
  });
}

/** The README a new repo's `.operator/` gets when the template has none. */
export const OPERATOR_README = `# .operator

The operator's drop folder: screenshots, pasted notes and other files made to show an agent
something. Gitignored except this README; agents process each file into a ticket, a doc, the log
or the archive, then delete it. The rules: the toolchain skill's \`references/storage.md\`,
"The operator's folder".
`;

const OPERATOR_IGNORE = ["/.operator/*", "!/.operator/README.md"];

/** Every new repo has the operator's drop folder: its README, and ignored but for it. */
function ensureOperatorFolder(root: string): void {
  const readme = join(root, ".operator", "README.md");
  if (!existsSync(readme)) {
    mkdirSync(join(root, ".operator"), { recursive: true });
    writeFileSync(readme, OPERATOR_README);
  }
  const ignore = join(root, ".gitignore");
  const lines = existsSync(ignore) ? readFileSync(ignore, "utf8").split("\n") : [];
  const missing = OPERATOR_IGNORE.filter((line) => !lines.includes(line));
  if (missing.length === 0) return;
  const lead = lines.length > 0 && lines.at(-1) !== "" ? "\n" : "";
  appendFileSync(ignore, `${lead}${missing.join("\n")}\n`);
}

export function resetRepo(root: string, options: ResetOptions): void {
  ensureOperatorFolder(root);
  emptyHistory(root);
  resetVersions(root);
  resetDocs(root, options);
  resetVibesConfig(root, options);
}
