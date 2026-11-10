import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readVibesConfig } from "@heygrady/vibes-config";
import { field, manifests, uvSources } from "../links/find.ts";
import { readText } from "../workspaces.ts";
import { ghJson, type Runner } from "./runner.ts";
import { ciChecks } from "./workflows.ts";

/** What the doctor knows about the repo before it asks GitHub anything. */
export interface Context {
  /** `owner/name`. */
  readonly repo: string;
  readonly owner: string;
  /** `vibes.json` `publish.prs`: GitHub mode, where PRs are the road to `main`. */
  readonly prs: boolean;
  /** `vibes.json` `publish.autoMerge` is not false: the release ceremony arms GitHub auto-merge. */
  readonly autoMerge: boolean;
  readonly strategy: string | undefined;
  readonly visibility: string | undefined;
  /** The text of every workflow, and whether the repo has any. */
  readonly workflows: ReadonlyMap<string, string>;
  /** A workflow runs `changesets/action`: versions land through a version PR, whose CI never runs. */
  readonly versionPr: boolean;
  /** `.github/dependabot.yml`, when there is one. */
  readonly dependabot: string | undefined;
  /** The GitHub repos (`owner/name`) the uv git sources pin, sorted: CI's clone token must reach each. */
  readonly gitHosts: readonly string[];
}

/** `owner/name` of every GitHub repo a pyproject's `[tool.uv.sources]` takes a git source from. */
export function gitHosts(root: string): string[] {
  const hosts = new Set<string>();
  for (const path of manifests(root).python)
    for (const table of uvSources(readText(root, path)).values()) {
      const url = field(table, "git") ?? "";
      const repo = /github\.com[/:]([^/]+\/[^/#?]+?)(?:\.git)?\/?(?:[#?].*)?$/.exec(url)?.[1];
      if (repo) hosts.add(repo);
    }
  return [...hosts].toSorted();
}

/** The repo to look at: `--repo`, or the one `gh repo view` finds from the working folder. */
export function resolveRepo(run: Runner, flag?: string): string | undefined {
  if (flag) return flag;
  return ghJson<{ nameWithOwner?: string }>(run, ["repo", "view", "--json", "nameWithOwner"])
    ?.nameWithOwner;
}

export function readWorkflows(root: string): Map<string, string> {
  const dir = join(root, ".github/workflows");
  const found = new Map<string, string>();
  if (!existsSync(dir)) return found;
  for (const file of readdirSync(dir).toSorted())
    if (/\.ya?ml$/.test(file))
      found.set(`.github/workflows/${file}`, readFileSync(join(dir, file), "utf8"));
  return found;
}

export function loadContext(root: string, repo: string): Context {
  const vibes = readVibesConfig(root);
  const dependabot = join(root, ".github/dependabot.yml");
  const workflows = readWorkflows(root);
  return {
    repo,
    owner: repo.split("/")[0] ?? repo,
    prs: vibes.ok ? vibes.config.publish.prs === true : false,
    autoMerge: vibes.ok ? vibes.config.publish.autoMerge !== false : true,
    strategy: vibes.ok ? vibes.config.publish.strategy : undefined,
    visibility: vibes.ok ? vibes.config.visibility : undefined,
    workflows,
    versionPr: usesVersionPr(workflows),
    dependabot: existsSync(dependabot) ? readFileSync(dependabot, "utf8") : undefined,
    gitHosts: gitHosts(root),
  };
}

/** The secret names a text reads (`secrets.NAME`), without the workflow's own GITHUB_TOKEN. */
export function secretRefs(text: string): string[] {
  const names = [...text.matchAll(/\bsecrets\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1] ?? "");
  return [...new Set(names)].filter((n) => n !== "GITHUB_TOKEN").toSorted();
}

export const usesVersionPr = (workflows: ReadonlyMap<string, string>): boolean =>
  [...workflows.values()].some((t) => t.includes("changesets/action"));

/**
 * The status checks `main` should require: the CI jobs that run on PRs, in a GitHub-mode repo that
 * versions in its branch (no version PR, whose CI never runs). Empty otherwise.
 */
export function wantedChecks(ctx: Pick<Context, "prs" | "versionPr" | "workflows">): string[] {
  return ctx.prs && !ctx.versionPr ? ciChecks(ctx.workflows) : [];
}
