import { commitScopes, messageProblems as conventionalProblems } from "@heygrady/publish";
import { usage } from "../../errors.ts";
import type { CommitPlan } from "./plan.ts";

/**
 * What is wrong with the plan's messages, one line each; empty means it can be applied. The
 * Conventional Commits check is the one `vibes-publish` versions with and the commit-msg hook
 * runs (ADR 0003); a commit pass writes its own headers, so git's `Merge`/`Revert` forms do not
 * pass here. Given the repo's `root`, a scope the repo does not allow is refused too, as the
 * commit-msg hook would (`commitScopes`: `vibes-hooks.json` `commitMsg.scopes`).
 */
export function messageProblems(plan: CommitPlan, root?: string): string[] {
  const scopes = root === undefined ? undefined : commitScopes(root);
  return plan.groups.flatMap((g) => {
    if (!g.message?.trim()) return [`${g.id}: no message`];
    const header = g.message.split("\n")[0]!;
    const problems = conventionalProblems(g.message, {
      gitMade: false,
      ...(scopes ? { scopes } : {}),
    });
    if (problems.length > 0) return problems.map((p) => `${g.id}: ${p}`);
    if (g.deletesOnly && /^feat\b|:\s*add\b/i.test(header))
      return [
        `${g.id}: "${header}" says add, but the group only deletes files; say what was removed (refactor or chore: remove ...)`,
      ];
    return [];
  });
}

/**
 * The plan with messages from `<group>=<message>` pairs (`--message`), so the commit agent never
 * edits the plan's JSON. `<group>` is a group's id or its scope when only one group has it.
 * `trailer` (`Committed-by: ...`) goes after a blank line on every message that lacks it.
 */
export function withMessages(
  plan: CommitPlan,
  pairs: readonly string[],
  trailer?: string,
): CommitPlan {
  const byGroup = new Map<string, string>();
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    if (at <= 0) throw usage(`--message takes <group>=<message>, not "${pair}"`);
    const key = pair.slice(0, at);
    const matches = plan.groups.filter((g) => g.id === key);
    const group =
      matches[0] ??
      (plan.groups.filter((g) => g.scope === key).length === 1
        ? plan.groups.find((g) => g.scope === key)
        : undefined);
    if (!group)
      throw usage(
        `no group ${key} in the plan (groups: ${plan.groups.map((g) => g.id).join(", ")})`,
      );
    byGroup.set(group.id, pair.slice(at + 1));
  }
  const signed = (m: string | undefined) =>
    m?.trim() && trailer && !m.includes(trailer) ? `${m.trimEnd()}\n\n${trailer}` : m;
  return {
    ...plan,
    groups: plan.groups.map((g) => ({ ...g, message: signed(byGroup.get(g.id) ?? g.message) })),
  };
}
