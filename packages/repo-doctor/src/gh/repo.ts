import { type Context, wantedChecks } from "./context.ts";
import { ok, type Row, warn } from "./row.ts";
import { ghJson, type Runner } from "./runner.ts";

interface RepoInfo {
  readonly private?: boolean;
  readonly default_branch?: string;
  readonly allow_merge_commit?: boolean;
  readonly allow_squash_merge?: boolean;
  readonly allow_rebase_merge?: boolean;
  readonly delete_branch_on_merge?: boolean;
  readonly allow_auto_merge?: boolean;
}

const SKILL = "gh-repo skill, Settings by mode";

const patch = (repo: string, flags: string) => `gh api -X PATCH repos/${repo} ${flags}`;

/**
 * Visibility against `vibes.json`; in GitHub mode, merge commits only, then a row each for
 * auto-merge (the release ceremony arms it, unless `publish.autoMerge` is false) and delete-on-merge.
 */
export function checkSettings(run: Runner, ctx: Context): Row[] {
  const info = ghJson<RepoInfo>(run, ["api", `repos/${ctx.repo}`]);
  if (info === undefined)
    return [warn("repo settings", `cannot read ${ctx.repo} (no access, or the repo is not there)`)];
  const rows = [repoSettings(info, ctx)];
  if (!ctx.prs) return rows;
  rows.push(
    !ctx.autoMerge
      ? ok("auto-merge", "not wanted (vibes.json publish.autoMerge is false)")
      : info.allow_auto_merge
        ? ok("auto-merge", "allowed: the release ceremony arms it, GitHub merges on green")
        : warn(
            "auto-merge",
            `off: the release ceremony cannot arm it and falls back to the CI wait and --merge (${SKILL})`,
            patch(ctx.repo, "-F allow_auto_merge=true"),
          ),
    info.delete_branch_on_merge
      ? ok("delete on merge", "on: GitHub deletes the branch when it merges")
      : warn(
          "delete on merge",
          `off: a merged branch stays on origin (${SKILL})`,
          patch(ctx.repo, "-F delete_branch_on_merge=true"),
        ),
  );
  return rows;
}

function repoSettings(info: RepoInfo, ctx: Context): Row {
  const off: string[] = [];
  const flags: string[] = [];
  const visibility = info.private ? "private" : "public";
  if (ctx.visibility && ctx.visibility !== visibility)
    off.push(`vibes.json says ${ctx.visibility}, GitHub says ${visibility}`);
  if (ctx.prs) {
    if (info.allow_squash_merge || info.allow_rebase_merge || !info.allow_merge_commit) {
      off.push("merge commits only (the atomic commits survive)");
      flags.push(
        "-F allow_merge_commit=true -F allow_squash_merge=false -F allow_rebase_merge=false",
      );
    }
  }
  if (off.length === 0)
    return ok("repo settings", `${visibility}${ctx.prs ? "; merge commits only" : ""}`);
  const fix = flags.length > 0 ? patch(ctx.repo, flags.join(" ")) : undefined;
  return warn("repo settings", `want ${off.join("; ")} (${SKILL})`, fix);
}

interface Ruleset {
  readonly id: number;
  readonly name: string;
  readonly enforcement: string;
  readonly conditions?: { readonly ref_name?: { readonly include?: readonly string[] } };
  readonly rules?: readonly {
    readonly type: string;
    readonly parameters?: { readonly required_status_checks?: readonly { context: string }[] };
  }[];
}

const MAIN_REFS = new Set(["~DEFAULT_BRANCH", "~ALL", "refs/heads/main"]);

/** The active rulesets that cover `main`, each read in full (the list has no rules). */
function mainRulesets(run: Runner, repo: string): Ruleset[] | undefined {
  const list = ghJson<{ id: number }[]>(run, ["api", `repos/${repo}/rulesets`]);
  if (list === undefined) return undefined;
  return list
    .map((l) => ghJson<Ruleset>(run, ["api", `repos/${repo}/rulesets/${l.id}`]))
    .filter((r): r is Ruleset => r !== undefined)
    .filter(
      (r) =>
        r.enforcement === "active" &&
        (r.conditions?.ref_name?.include ?? []).some((ref) => MAIN_REFS.has(ref)),
    );
}

const RULESET_FIX = (repo: string) =>
  `gh api -X POST repos/${repo}/rulesets --input <ruleset.json> (${SKILL})`;

/**
 * The rulesets on `main`: no deletion and no force push, which protect history. No PR rule is
 * expected (`gh protect` adds it). A GitHub-mode repo that versions in-branch requires its CI
 * checks, so auto-merge waits for green; a repo with a version PR requires none, since that PR's
 * CI never runs.
 */
export function checkRulesets(run: Runner, ctx: Context): Row[] {
  const sets = mainRulesets(run, ctx.repo);
  if (sets === undefined)
    return [warn("main ruleset", "cannot read the rulesets (the token needs repo admin)")];
  const types = new Set(sets.flatMap((r) => (r.rules ?? []).map((x) => x.type)));
  const missing = [
    ...(types.has("deletion") ? [] : ["deletion"]),
    ...(types.has("non_fast_forward") ? [] : ["non_fast_forward"]),
  ];
  const rows: Row[] = [];
  const names = sets.map((r) => r.name).join(", ");
  rows.push(
    missing.length === 0
      ? ok("main ruleset", `${names}: no deletion, no force push`)
      : warn(
          "main ruleset",
          `${sets.length === 0 ? "no active ruleset on main" : names} lacks ${missing.join(", ")}`,
          RULESET_FIX(ctx.repo),
        ),
  );
  rows.push(requiredChecksRow(sets, ctx));
  const classic = run("gh", ["api", `repos/${ctx.repo}/branches/main/protection`]);
  rows.push(
    classic.status === 0
      ? warn(
          "classic protection",
          "main also has classic branch protection; rulesets replace it",
          `gh api -X DELETE repos/${ctx.repo}/branches/main/protection`,
        )
      : ok("classic protection", "none (rulesets are the one place)"),
  );
  return rows;
}

const PROTECT = "yarn repo-doctor gh protect --apply";

/** The `required checks` row: missing warns in GitHub mode without a version PR; present warns with one. */
function requiredChecksRow(sets: readonly Ruleset[], ctx: Context): Row {
  const required = sets
    .flatMap((r) => r.rules ?? [])
    .filter((r) => r.type === "required_status_checks")
    .flatMap((r) => r.parameters?.required_status_checks ?? [])
    .map((c) => c.context);
  const has = sets.some((r) => (r.rules ?? []).some((x) => x.type === "required_status_checks"));
  if (ctx.versionPr)
    return has
      ? warn(
          "required checks",
          "main requires a status check: off policy here (it blocks the version PR, whose CI never runs)",
          `remove the required_status_checks rule from the ruleset on github.com/${ctx.repo}/rules`,
        )
      : ok("required checks", "none on main (a version PR's CI never runs)");
  if (!ctx.prs)
    return ok(
      "required checks",
      has ? `main requires ${required.join(", ")}` : "none (backup mode)",
    );
  const want = wantedChecks(ctx);
  if (want.length === 0)
    return warn(
      "required checks",
      "no workflow runs on pull_request: there is no CI check to require",
    );
  const missing = want.filter((c) => !required.includes(c));
  if (missing.length === 0)
    return ok(
      "required checks",
      `main requires ${required.join(", ")}: auto-merge waits for green`,
    );
  return warn(
    "required checks",
    required.length === 0
      ? `main requires no status check, so auto-merge would merge before CI (want ${want.join(", ")})`
      : `main requires ${required.join(", ")}, not ${missing.join(", ")}`,
    PROTECT,
  );
}

interface ActionsPermissions {
  readonly default_workflow_permissions?: string;
  readonly can_approve_pull_request_reviews?: boolean;
}

/** The default token reads only; Actions may open PRs when a workflow runs the changesets action. */
export function checkActions(run: Runner, ctx: Context): Row {
  if (ctx.workflows.size === 0) return ok("actions", "no workflows");
  const perms = ghJson<ActionsPermissions>(run, [
    "api",
    `repos/${ctx.repo}/actions/permissions/workflow`,
  ]);
  if (perms === undefined) return warn("actions", "cannot read the workflow permissions");
  const needsPrs = [...ctx.workflows.values()].some((t) => t.includes("changesets/action"));
  const off: string[] = [];
  if (perms.default_workflow_permissions !== "read") off.push("the default token should be read");
  if (needsPrs && !perms.can_approve_pull_request_reviews)
    off.push("Actions must be allowed to create PRs (a workflow runs changesets/action)");
  if (off.length === 0)
    return ok("actions", `default token read${needsPrs ? "; Actions may create PRs" : ""}`);
  return warn(
    "actions",
    off.join("; "),
    `gh api -X PUT repos/${ctx.repo}/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=${needsPrs}`,
  );
}
