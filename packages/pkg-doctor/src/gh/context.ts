import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readVibesConfig } from "@heygrady/vibes-config";
import { ghJson, type Runner } from "./runner.ts";

/** What the doctor knows about the repo before it asks GitHub anything. */
export interface Context {
  /** `owner/name`. */
  readonly repo: string;
  readonly owner: string;
  /** `vibes.json` `publish.prs`: GitHub mode, where PRs are the road to `main`. */
  readonly prs: boolean;
  readonly strategy: string | undefined;
  readonly visibility: string | undefined;
  /** The text of every workflow, and whether the repo has any. */
  readonly workflows: ReadonlyMap<string, string>;
  /** `.github/dependabot.yml`, when there is one. */
  readonly dependabot: string | undefined;
}

/** The repo to look at: `--repo`, or the one `gh repo view` finds from the working folder. */
export function resolveRepo(run: Runner, flag?: string): string | undefined {
  if (flag) return flag;
  return ghJson<{ nameWithOwner?: string }>(run, ["repo", "view", "--json", "nameWithOwner"])
    ?.nameWithOwner;
}

function readWorkflows(root: string): Map<string, string> {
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
  return {
    repo,
    owner: repo.split("/")[0] ?? repo,
    prs: vibes.ok ? vibes.config.publish.prs === true : false,
    strategy: vibes.ok ? vibes.config.publish.strategy : undefined,
    visibility: vibes.ok ? vibes.config.visibility : undefined,
    workflows: readWorkflows(root),
    dependabot: existsSync(dependabot) ? readFileSync(dependabot, "utf8") : undefined,
  };
}

/** The secret names a text reads (`secrets.NAME`), without the workflow's own GITHUB_TOKEN. */
export function secretRefs(text: string): string[] {
  const names = [...text.matchAll(/\bsecrets\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1] ?? "");
  return [...new Set(names)].filter((n) => n !== "GITHUB_TOKEN").toSorted();
}
