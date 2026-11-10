import { ghJson, type Runner } from "./runner.ts";

interface Rule {
  readonly type: string;
  readonly parameters?: Record<string, unknown>;
}

interface Ruleset {
  readonly name: string;
  readonly target: string;
  readonly enforcement: string;
  readonly conditions: { readonly ref_name: { readonly include: string[]; exclude: string[] } };
  readonly bypass_actors: unknown[];
  readonly rules: readonly Rule[];
}

/** The one ruleset every GitHub repo gets: the default branch moves only by merged PR. */
export const RULESET_NAME = "main by PR only";

/** The body `gh api repos/<r>/rulesets` takes. No bypass actors: nobody skips it, the owner included. */
export const RULESET: Ruleset = {
  name: RULESET_NAME,
  target: "branch",
  enforcement: "active",
  conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] as string[] } },
  bypass_actors: [] as unknown[],
  rules: [
    { type: "deletion" },
    { type: "non_fast_forward" },
    {
      type: "pull_request",
      parameters: {
        required_approving_review_count: 0,
        dismiss_stale_reviews_on_push: false,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: false,
      },
    },
  ],
};

interface Existing {
  readonly id: number;
  readonly name: string;
  readonly target?: string;
  readonly enforcement?: string;
  readonly conditions?: { readonly ref_name?: { readonly include?: string[]; exclude?: string[] } };
  readonly bypass_actors?: unknown[];
  readonly rules?: { readonly type: string; readonly parameters?: Record<string, unknown> }[];
}

export interface ProtectOutcome {
  readonly lines: string[];
  /** 0 when the ruleset is in place (or was just made so), 1 when it is missing or differs on a dry run, or a call failed. */
  readonly code: 0 | 1;
}

/** What differs between the ruleset on the repo and ours; empty when they match. */
function differences(have: Existing, want: Ruleset): string[] {
  const off: string[] = [];
  if (have.target !== "branch") off.push("target is not branch");
  if (have.enforcement !== "active") off.push(`enforcement is ${have.enforcement ?? "unset"}`);
  const include = have.conditions?.ref_name?.include ?? [];
  if (include.length !== 1 || include[0] !== "~DEFAULT_BRANCH")
    off.push("does not cover exactly the default branch");
  if ((have.conditions?.ref_name?.exclude ?? []).length > 0) off.push("excludes refs");
  if ((have.bypass_actors ?? []).length > 0) off.push("has bypass actors");
  const types = (have.rules ?? []).map((r) => r.type).toSorted();
  const wantTypes = want.rules.map((r) => r.type).toSorted();
  if (types.join() !== wantTypes.join()) off.push(`rules are ${types.join(", ") || "none"}`);
  const pr = have.rules?.find((r) => r.type === "pull_request")?.parameters;
  if (pr && pr.required_approving_review_count !== 0) off.push("the PR rule wants approvals");
  return off;
}

/**
 * `repo-doctor gh protect`: dry run says whether the "main by PR only" ruleset exists on the repo
 * and how it differs. With `apply` it POSTs the ruleset when absent, PUTs it when the same-named
 * one differs, and does nothing when it matches (idempotent, never a duplicate). The body goes in
 * on stdin; nothing is bypassed and no admin override is used. It requires no status check, and a
 * `required_status_checks` rule on the same-named ruleset is a difference it removes: the version
 * PR that CI opens never runs its checks, so a required one would block it (gh-repo skill).
 */
export function runProtect(run: Runner, repo: string, apply: boolean): ProtectOutcome {
  const want = RULESET;
  const lines = [`${repo}: ${apply ? "apply" : "dry run"} (ruleset "${RULESET_NAME}")`];
  const list = ghJson<{ id: number; name: string }[]>(run, ["api", `repos/${repo}/rulesets`]);
  if (list === undefined)
    return {
      lines: [...lines, "  cannot read the rulesets (the token needs repo admin)"],
      code: 1,
    };
  const found = list.find((r) => r.name === RULESET_NAME);
  const have = found && ghJson<Existing>(run, ["api", `repos/${repo}/rulesets/${found.id}`]);
  if (found && !have) return { lines: [...lines, `  cannot read ruleset ${found.id}`], code: 1 };
  const off = have ? differences(have, want) : [];
  if (have && off.length === 0) return { lines: [...lines, "  in place: nothing to do"], code: 0 };
  const action = have ? `update ruleset ${have.id} (${off.join("; ")})` : "create the ruleset";
  if (!apply)
    return {
      lines: [...lines, `  ${have ? "differs" : "missing"}: ${action}; run again with --apply`],
      code: 1,
    };
  const args = have
    ? ["api", "-X", "PUT", `repos/${repo}/rulesets/${have.id}`, "--input", "-"]
    : ["api", "-X", "POST", `repos/${repo}/rulesets`, "--input", "-"];
  const done = run("gh", args, JSON.stringify(want));
  if (done.status !== 0)
    return {
      lines: [...lines, `  ${action}: gh failed: ${done.stderr.trim() || done.stdout.trim()}`],
      code: 1,
    };
  return { lines: [...lines, `  ${have ? "updated" : "created"}`], code: 0 };
}
