import { homedir } from "node:os";
import { checkAuth, checkPackages, checkRegistryToken } from "./account.ts";
import { loadContext, resolveRepo } from "./context.ts";
import { checkHomeSecrets, checkRegistryConfig } from "./home.ts";
import { checkActions, checkRulesets, checkSettings } from "./repo.ts";
import type { Report, Row } from "./row.ts";
import type { Runner } from "./runner.ts";
import { checkCollaborators, checkSecrets } from "./secrets.ts";

/**
 * The gh doctor: read-only checks of the repo's GitHub side, against what its mode wants
 * (`vibes.json` `publish.prs`). Every call goes through `run`. A repo that cannot be found is
 * an AggregateError (usage, exit 2), anything else off is a warn row. The machine's own rows
 * (`home secrets`, `registry config`) read the rc files under `home`.
 */
export function ghDoctor(
  run: Runner,
  root: string,
  repoFlag?: string,
  home: string = homedir(),
): Report {
  const repo = resolveRepo(run, repoFlag);
  if (repo === undefined)
    throw new AggregateError([
      new Error("no GitHub repo here: run it inside a clone, or pass --repo owner/name"),
    ]);
  const ctx = loadContext(root, repo);
  const rows: Row[] = [
    checkAuth(run, ctx),
    checkRegistryToken(run, ctx),
    checkHomeSecrets(home),
    checkRegistryConfig(home),
    ...checkSettings(run, ctx),
    ...checkRulesets(run, ctx),
    ...checkActions(run, ctx),
    ...checkSecrets(run, ctx),
    checkCollaborators(run, ctx),
    checkPackages(run, ctx),
  ].filter((r): r is Row => r !== undefined);
  return { repo, mode: ctx.prs ? "github" : "backup", rows };
}
