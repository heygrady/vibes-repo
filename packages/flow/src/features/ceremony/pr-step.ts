import { describePlan, planVersions, untaggedVersions } from "@heygrady/publish";
import { flowRemote, git, mainRef, tryGit } from "../../git.ts";
import { commitDoneLine } from "../finish/done-commit.ts";
import { createPr } from "../finish/create-pr.ts";
import { readPr } from "../finish/pr.ts";
import { readEvents } from "./log.ts";
import { prBody } from "./pr-body.ts";
import type { PinnedLink } from "./resume.ts";
import { openState } from "./state.ts";

/**
 * The ceremony's `pr` step: commit the done line (`commitDoneLine`, which pushes), push the branch
 * with its tags, then reuse the open PR or open one from the template. Returns the PR's number.
 * In every mode with a remote, GitHub mode or not, the done line is committed before the push
 * (ADR 0004, one CI run per ceremony): the PR's CI runs once, on its final head. A done line pushed
 * after the PR opened started a second run (vibes-repo-example PR #9, flow 0.24.0). A PR not open
 * yet has no number, so its done line says `by PR`; the landing or the finish finds that commit at
 * HEAD and pushes nothing new.
 */
export function prStep(
  root: string,
  branch: string,
  pinned: readonly PinnedLink[],
  env: NodeJS.ProcessEnv | undefined,
  say: (line: string) => void,
  now: Date = new Date(),
): number {
  const remote = flowRemote(root)!;
  // Read before the done line, which closes the branch's BRANCH OPEN line.
  const what = openState(readEvents(root)).branches.find((b) => b.text === branch)?.what;
  const existing = readPr(root, branch, env);
  const open = existing.state.startsWith("open") && existing.number !== undefined;
  commitDoneLine(root, branch, open ? existing.number : "by PR", now);
  say("pr: RELEASE CEREMONY done committed, so CI runs once on the final head");
  git(root, ["push", "-q", "-u", remote, "HEAD", "--follow-tags"]);
  if (open) {
    say(`pr: reusing #${existing.number}`);
    return existing.number!;
  }
  const subjects = (tryGit(root, ["log", "--format=%s", "--reverse", `${remote}/main..HEAD`]) ?? "")
    .split("\n")
    .filter(Boolean);
  const body = prBody(root, {
    summary: what ?? branch,
    changes: subjects.slice(0, 40),
    validation: ["[x] `yarn check` and `yarn test` passed (run by `vibes-flow ceremony`)"],
    artifacts:
      [
        pinned.length
          ? `Links pinned before the merge: ${pinned.map((p) => p.name).join(", ")}.`
          : "",
        pendingVersions(root),
      ]
        .filter(Boolean)
        .join("\n\n") || "None.",
  });
  const url = createPr(root, branch, what ?? subjects[0] ?? branch, body, env);
  say(`pr: opened ${url}`);
  const number = Number(/\/pull\/(\d+)\s*$/.exec(url)?.[1]);
  return Number.isFinite(number) ? number : (readPr(root, branch, env).number ?? 0);
}

/**
 * The versions this branch brings: in GitHub mode the ceremony has set them on the branch
 * untagged (CI tags and publishes them once it merges), and any bumps still pending (a branch
 * versioned with `--skip-version`, or outside a ceremony) are listed as `vibes-publish status`
 * computes them. With no kept changesets in the diff (ADR 0003), the PR body is where a reviewer
 * sees them.
 */
export function pendingVersions(root: string): string {
  let set: string[];
  let lines: string[];
  try {
    // Set on this branch: the commit that set it is not on main yet.
    set = untaggedVersions(root)
      .filter(
        (u) => tryGit(root, ["merge-base", "--is-ancestor", u.at, mainRef(root)]) === undefined,
      )
      .map((u) => u.tag);
    lines = planVersions(root).map(describePlan);
  } catch (error) {
    return `Pending versions: unknown (${(error as Error).message}); run \`vibes-publish status\`.`;
  }
  const out: string[] = [];
  if (set.length > 0)
    out.push(
      "Versions this PR sets (CI tags and publishes them once it merges):",
      "",
      ...set.map((t) => `- ${t}`),
    );
  if (lines.length > 0)
    out.push(
      ...(out.length > 0 ? [""] : []),
      "Pending versions (`vibes-publish status`; the next ceremony versions them):",
      "",
      ...lines.map((l) => `- ${l}`),
    );
  return out.join("\n");
}
