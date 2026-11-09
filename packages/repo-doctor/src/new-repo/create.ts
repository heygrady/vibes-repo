import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { link } from "../links/ops.ts";
import { partialLinks } from "../links/ts-set.ts";
import { readText } from "../workspaces.ts";
import { extractTemplate, templateHead } from "./copy.ts";
import {
  EXAMPLE_KINDS,
  EXAMPLES,
  type Example,
  type ExampleKind,
  resolveKeep,
} from "./examples.ts";
import { dropPythonDev, dropWorkspaces, dropYarnExtension } from "./prune.ts";
import { mentions, renameAll } from "./rename.ts";
import { resetRepo } from "./reset.ts";

export interface RepoOptions {
  /** Where the new repo goes: missing or empty. */
  readonly target: string;
  /** Its root name: package.json, pyproject.toml, the `@<name>/` scope. */
  readonly name: string;
  /** The template repo; only read (`git archive HEAD`). */
  readonly template: string;
  readonly keep?: readonly ExampleKind[];
  readonly remote?: string | undefined;
  readonly dryRun?: boolean;
  /** The day it starts, for the board and the track (YYYY-MM-DD). */
  readonly date?: string;
}

export interface RepoReport {
  readonly target: string;
  readonly templateName: string;
  readonly head: string;
  readonly kept: ExampleKind[];
  /** Kept because a kept example uses them. */
  readonly added: ExampleKind[];
  readonly dropped: ExampleKind[];
  readonly renamed: number;
  /** `file:line` still naming a dropped example: for the agent to rewrite. */
  readonly stale: string[];
  /** Manifest changes from linking the rest of a linked package's set (`link`). */
  readonly linked: string[];
}

const NAME = /^[a-z][a-z0-9-]*[a-z0-9]$/;

/** A path with links resolved, though it may not exist yet (macOS: /var is /private/var). */
function real(path: string): string {
  const full = resolve(path);
  if (existsSync(full)) return realpathSync(full);
  const parent = dirname(full);
  return parent === full ? full : join(real(parent), basename(full));
}

/** Refuse what would hurt: a bad name, a used folder, a folder inside the template. */
function refuse(options: RepoOptions): string | undefined {
  if (!NAME.test(options.name))
    return `name "${options.name}" must be lowercase letters, digits and dashes`;
  if (!existsSync(join(options.template, ".git")))
    return `template ${options.template} is not a git repo`;
  const target = resolve(options.target);
  const inside = relative(real(options.template), real(target));
  if (!inside.startsWith("..") && !isAbsolute(inside))
    return `${options.target} is inside the template; pick a folder outside it`;
  if (existsSync(target) && readdirSync(target).length > 0) return `${options.target} is not empty`;
  return undefined;
}

function today(): string {
  return new Date().toLocaleDateString("en-CA");
}

/** Make the new repo in `dir`: copy, drop, rename, reset. No installs, no git. */
function build(dir: string, options: RepoOptions): Omit<RepoReport, "target"> {
  const head = templateHead(options.template);
  extractTemplate(options.template, dir);
  const templateName = (JSON.parse(readText(dir, "package.json")) as { name: string }).name;
  const { keep: kept, added } = resolveKeep(options.keep ?? EXAMPLE_KINDS);
  const dropped = EXAMPLE_KINDS.filter((k) => !kept.includes(k));
  const removed = dropWorkspaces(
    dir,
    dropped.map((k) => EXAMPLES[k].dir),
    kept.map((k) => EXAMPLES[k].dir),
  );
  for (const kind of dropped) {
    const example: Example = EXAMPLES[kind];
    if (example.yarnExtension) dropYarnExtension(dir, example.yarnExtension);
    if (example.pyDev) dropPythonDev(dir, example.pyDev);
  }
  const renamed = renameAll(dir, templateName, options.name).length;
  resetRepo(dir, {
    date: options.date ?? today(),
    template: templateName,
    head,
    remote: options.remote,
  });
  const stale = mentions(
    dir,
    dropped.flatMap((k) => {
      const example: Example = EXAMPLES[k];
      return [basename(example.dir), ...(example.words ?? [])];
    }),
    removed,
  );
  return { templateName, head, kept, added, dropped, renamed, stale, linked: linkSets(dir) };
}

/**
 * The template's links to the standard's tools as complete sets: a linked package whose
 * same-checkout `workspace:` deps lack a portal is linked again, the way `link` links a set.
 */
function linkSets(dir: string): string[] {
  return partialLinks(dir).flatMap((p) => {
    const done = link(dir, p.dir);
    return typeof done === "string"
      ? []
      : done.changed.filter((line) => line.includes("(a workspace dep"));
  });
}

function git(cwd: string, args: string[]): void {
  const done = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  if (done.status !== 0) throw new Error(`git ${args.join(" ")}: ${done.stderr.trim()}`);
}

/**
 * A new repo from the template, renamed and reset, with `git init` (and `origin`, given a
 * remote). A dry run builds it in a temporary folder, reports, and deletes it.
 */
export function createRepo(options: RepoOptions): RepoReport {
  const why = refuse(options);
  if (why) throw new Error(why);
  const target = resolve(options.target);
  if (options.dryRun) {
    const scratch = mkdtempSync(join(tmpdir(), "new-repo-"));
    try {
      return { target, ...build(scratch, options) };
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  mkdirSync(target, { recursive: true });
  const report = { target, ...build(target, options) };
  git(target, ["init", "-q", "-b", "main"]);
  if (options.remote) git(target, ["remote", "add", "origin", options.remote]);
  return report;
}
