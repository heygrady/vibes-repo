import { spawnSync } from "node:child_process";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { currentBranch } from "../../git.ts";
import type { PrFacts } from "../finish/pr.ts";
import { type CeremonyRecord, readRecord } from "./resume.ts";

/** Whether the ceremony arms auto-merge, and if not, the reason it says out loud. */
export type ArmPlan = { readonly arm: true } | { readonly arm: false; readonly why: string };

export interface ArmFacts {
  /** `vibes.json` `publish.autoMerge` is false. */
  readonly optedOut: boolean;
  /** The status checks `main` requires (GitHub's rules for the branch); undefined if unreadable. */
  readonly requiredChecks: readonly string[] | undefined;
  /** Why the rules could not be read. */
  readonly rulesError?: string;
}

/**
 * Arm only when GitHub will wait for CI: with no required status check, auto-merge on a clean PR
 * merges at once, before CI has run (`repo-doctor gh protect --apply` adds the check).
 */
export function armPlan(f: ArmFacts): ArmPlan {
  if (f.optedOut) return { arm: false, why: "vibes.json publish.autoMerge is false" };
  if (f.requiredChecks === undefined)
    return { arm: false, why: `cannot read main's rules (${f.rulesError ?? "gh failed"})` };
  if (f.requiredChecks.length === 0)
    return {
      arm: false,
      why: "main requires no status check, so GitHub would merge before CI ran (fix: yarn repo-doctor gh protect --apply)",
    };
  return { arm: true };
}

/** What an armed ceremony does with the PR as GitHub has it now. */
export type ArmedNext = "land" | "red" | "waiting" | "closed" | "unknown";

export function armedNext(pr: PrFacts): ArmedNext {
  if (pr.error) return "unknown";
  if (pr.state === "merged") return "land";
  if (pr.state === "open-red") return "red";
  if (pr.state === "closed" || pr.state === "none") return "closed";
  return "waiting";
}

export const autoMergeOptedOut = (root: string): boolean =>
  vibesConfigOrUndefined(root)?.publish.autoMerge === false;

interface Rule {
  readonly type: string;
  readonly parameters?: {
    readonly required_status_checks?: readonly { readonly context: string }[];
  };
}

/** The checks GitHub requires on `main` (any reader may ask), from `gh api .../rules/branches/main`. */
export function requiredChecks(
  root: string,
  env: NodeJS.ProcessEnv = process.env,
): Pick<ArmFacts, "requiredChecks" | "rulesError"> {
  const done = spawnSync("gh", ["api", "repos/{owner}/{repo}/rules/branches/main"], {
    cwd: root,
    encoding: "utf8",
    env,
  });
  if (done.error || done.status !== 0)
    return {
      requiredChecks: undefined,
      rulesError: (done.error?.message ?? done.stderr ?? "").trim() || "gh failed",
    };
  try {
    const rules = JSON.parse(done.stdout) as Rule[];
    return {
      requiredChecks: rules
        .filter((r) => r.type === "required_status_checks")
        .flatMap((r) => r.parameters?.required_status_checks ?? [])
        .map((c) => c.context),
    };
  } catch {
    return { requiredChecks: undefined, rulesError: "gh printed something that is not JSON" };
  }
}

/** `gh pr merge <n> --auto --merge`: GitHub merges with a merge commit when the checks pass. */
export function armAutoMerge(
  root: string,
  pr: number,
  env: NodeJS.ProcessEnv = process.env,
): { readonly ok: true } | { readonly ok: false; readonly why: string } {
  const done = spawnSync("gh", ["pr", "merge", String(pr), "--auto", "--merge"], {
    cwd: root,
    encoding: "utf8",
    env,
  });
  if (!done.error && done.status === 0) return { ok: true };
  const why = (done.error?.message ?? done.stderr ?? done.stdout ?? "").trim();
  return { ok: false, why: `gh refused auto-merge${why ? `: ${why}` : ""}` };
}

/**
 * The armed ceremony this tree is on (its branch, or `main` after a pull by hand), for `finish`,
 * `branch` and `status`: once GitHub merges, they carry it on. Undefined when none is armed.
 */
export function armedRecord(root: string): CeremonyRecord | undefined {
  const record = readRecord(root);
  const here = currentBranch(root);
  return record?.merge === "auto" && (here === record.branch || here === "main")
    ? record
    : undefined;
}

/** Arm when `armPlan` says to (opt-out, required check), else the reason it did not. */
export function tryArm(
  root: string,
  pr: number,
  env?: NodeJS.ProcessEnv,
): { readonly ok: true } | { readonly ok: false; readonly why: string } {
  const plan = armPlan({ optedOut: autoMergeOptedOut(root), ...requiredChecks(root, env) });
  return plan.arm ? armAutoMerge(root, pr, env) : { ok: false, why: plan.why };
}
