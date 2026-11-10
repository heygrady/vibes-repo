import { define } from "gunshi";
import {
  loadContext,
  readWorkflows,
  resolveRepo,
  usesVersionPr,
  wantedChecks,
} from "../gh/context.ts";
import { readVibesConfig } from "@heygrady/vibes-config";
import {
  ghDoctor,
  offCount,
  renderReport,
  runProtect,
  runSecrets,
  spawnRunner,
} from "../gh/index.ts";

/** `repo-doctor gh secrets [<owner/repo>] [--apply]`: the Keychain secrets bin. */
function secrets(repoArg: string | undefined, flag: string | undefined, apply: boolean): void {
  const repo = repoArg ?? resolveRepo(spawnRunner, flag);
  if (!repo) throw new AggregateError([new Error("no repo found: pass owner/name")]);
  const outcome = runSecrets(spawnRunner, loadContext(process.cwd(), repo), apply);
  console.log(outcome.lines.join("\n"));
  if (outcome.code !== 0) process.exitCode = 1;
}

/**
 * `repo-doctor gh protect [<owner/repo>] [--apply]`: the "main by PR only" ruleset, requiring the
 * CI checks of the working folder's workflows in a GitHub-mode repo that versions in-branch.
 */
function protect(repoArg: string | undefined, flag: string | undefined, apply: boolean): void {
  const repo = repoArg ?? resolveRepo(spawnRunner, flag);
  if (!repo) throw new AggregateError([new Error("no repo found: pass owner/name")]);
  const vibes = readVibesConfig(process.cwd());
  const workflows = readWorkflows(process.cwd());
  const checks = wantedChecks({
    prs: vibes.ok && vibes.config.publish.prs === true,
    versionPr: usesVersionPr(workflows),
    workflows,
  });
  const outcome = runProtect(spawnRunner, repo, apply, checks);
  console.log(outcome.lines.join("\n"));
  if (outcome.code !== 0) process.exitCode = 1;
}

export default define({
  args: {
    action: {
      type: "positional",
      required: false,
      description:
        "secrets: push the Keychain's CI secrets to the repo; protect: the main-by-PR-only ruleset (both dry run unless --apply)",
    },
    target: { type: "positional", required: false, description: "secrets, protect: owner/name" },
    repo: { type: "string", description: "owner/name (default: the repo gh finds from here)" },
    json: { type: "boolean", description: "Print JSON, for programs" },
    apply: {
      type: "boolean",
      description: "secrets, protect: make the change (default: only look)",
    },
  },
  run: ({ values }) => {
    if (values.action !== undefined && values.action !== "secrets" && values.action !== "protect")
      throw new AggregateError([new Error(`unexpected argument: ${values.action}`)]);
    if (values.action === "protect") return protect(values.target, values.repo, !!values.apply);
    if (values.action === "secrets") return secrets(values.target, values.repo, !!values.apply);
    if (values.target !== undefined || values.apply)
      throw new AggregateError([
        new Error("--apply and a repo argument belong to gh secrets and gh protect"),
      ]);
    // Read-only: only `gh` reads and `yarn npm whoami` run, and nothing is changed.
    const report = ghDoctor(spawnRunner, process.cwd(), values.repo);
    console.log(values.json ? JSON.stringify(report, null, 2) : renderReport(report));
    if (offCount(report) > 0) process.exitCode = 1;
  },
});
