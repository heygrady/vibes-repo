import { wantedChecks } from "./checks.ts";
import type { Context } from "./context.ts";
import { ok, type Row, warn } from "./row.ts";
import { ghJson, type Runner } from "./runner.ts";

interface RepoInfo {
  readonly private?: boolean;
  readonly default_branch?: string;
  readonly allow_merge_commit?: boolean;
  readonly allow_squash_merge?: boolean;
  readonly allow_rebase_merge?: boolean;
  readonly delete_branch_on_merge?: boolean;
}

const SKILL = "gh-repo skill, Settings by mode";

const patch = (repo: string, flags: string) => `gh api -X PATCH repos/${repo} ${flags}`;

/** Visibility against `vibes.json`; in GitHub mode, merge commits only and delete-on-merge. */
export function checkSettings(run: Runner, ctx: Context): Row[] {
  const info = ghJson<RepoInfo>(run, ["api", `repos/${ctx.repo}`]);
  if (info === undefined)
    return [warn("repo settings", `cannot read ${ctx.repo} (no access, or the repo is not there)`)];
  const rows = [repoSettings(info, ctx)];
  if (!ctx.prs) return rows;
  rows.push(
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
 * expected (`gh protect` adds it). The required checks are `requiredChecksRow`'s.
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

const PROTECT_FIX = "yarn repo-doctor gh protect --apply";

/**
 * The `required checks` row, against `wantedChecks`: a check the workflows earn (`check-test`; where
 * a `changesets/action` version PR comes, only once a GitHub App token opens it) and `main` does not
 * require is the warning. Where such a version PR comes without that token, a required check is the
 * warning, since that PR's checks never run and it could not merge; otherwise other checks are
 * listed, not judged.
 */
function requiredChecksRow(sets: readonly Ruleset[], ctx: Context): Row {
  const required = sets
    .flatMap((r) => r.rules ?? [])
    .filter((r) => r.type === "required_status_checks")
    .flatMap((r) => r.parameters?.required_status_checks ?? [])
    .map((c) => c.context);
  const has = sets.some((r) => (r.rules ?? []).some((x) => x.type === "required_status_checks"));
  const wanted = wantedChecks(ctx).checks;
  if (wanted.length > 0) {
    const missing = wanted.filter((c) => !required.includes(c));
    return missing.length === 0
      ? ok("required checks", `main requires ${required.join(", ")}`)
      : warn(
          "required checks",
          `main does not require ${missing.join(", ")}: a PR, the version PR included, could merge on red`,
          PROTECT_FIX,
        );
  }
  if (ctx.versionPr)
    return has
      ? warn(
          "required checks",
          `main requires ${required.join(", ") || "a status check"}: off policy until the release workflow mints a GitHub App token (changesets/action opens the version PR with GITHUB_TOKEN, so that PR's checks never run and it could not merge)`,
          `${PROTECT_FIX}, or remove the required_status_checks rule at github.com/${ctx.repo}/rules`,
        )
      : ok(
          "required checks",
          "none on main (the changesets version PR's checks never run without an App token)",
        );
  return ok("required checks", has ? `main requires ${required.join(", ")}` : "none (backup mode)");
}

interface ActionsPermissions {
  readonly default_workflow_permissions?: string;
  readonly can_approve_pull_request_reviews?: boolean;
}

const ACTIONS_FIX = (repo: string, prs: boolean) =>
  `gh api -X PUT repos/${repo}/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=${prs}`;

/**
 * Two rows: `actions` (the default token reads only) and, where a version PR comes
 * (`changesets/action`; GitHub mode has none since ADR 0004), `actions PRs`: Actions may create
 * PRs, since CI opens the version PR.
 */
export function checkActions(run: Runner, ctx: Context): Row[] {
  if (ctx.workflows.size === 0) return [ok("actions", "no workflows")];
  const perms = ghJson<ActionsPermissions>(run, [
    "api",
    `repos/${ctx.repo}/actions/permissions/workflow`,
  ]);
  if (perms === undefined) return [warn("actions", "cannot read the workflow permissions")];
  const needsPrs = ctx.versionPr;
  const prs = !!perms.can_approve_pull_request_reviews;
  const rows = [
    perms.default_workflow_permissions === "read"
      ? ok("actions", "default token read")
      : warn("actions", "the default token should be read", ACTIONS_FIX(ctx.repo, prs || needsPrs)),
  ];
  if (needsPrs)
    rows.push(
      prs
        ? ok("actions PRs", "Actions may create PRs (CI opens the version PR)")
        : warn(
            "actions PRs",
            `Actions may not create PRs, so CI cannot open the version PR (${SKILL})`,
            ACTIONS_FIX(ctx.repo, true),
          ),
    );
  return rows;
}
