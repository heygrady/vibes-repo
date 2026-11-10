import { git, tryGit } from "../../git.ts";
import { createPr } from "../finish/create-pr.ts";
import { readPr } from "../finish/pr.ts";
import { readEvents } from "./log.ts";
import { prBody } from "./pr-body.ts";
import type { PinnedLink } from "./resume.ts";
import { openState } from "./state.ts";

/**
 * The ceremony's `pr` step: push the branch with its tags, then reuse the open PR or open one from
 * the template. Returns the PR's number.
 */
export function prStep(
  root: string,
  branch: string,
  pinned: readonly PinnedLink[],
  env: NodeJS.ProcessEnv | undefined,
  say: (line: string) => void,
): number {
  git(root, ["push", "-q", "-u", "origin", "HEAD", "--follow-tags"]);
  const existing = readPr(root, branch, env);
  if (existing.state.startsWith("open") && existing.number !== undefined) {
    say(`pr: reusing #${existing.number}`);
    return existing.number;
  }
  const what = openState(readEvents(root)).branches.find((b) => b.text === branch)?.what;
  const subjects = (tryGit(root, ["log", "--format=%s", "--reverse", "origin/main..HEAD"]) ?? "")
    .split("\n")
    .filter(Boolean);
  const body = prBody(root, {
    summary: what ?? branch,
    changes: subjects.slice(0, 40),
    validation: ["[x] `yarn check` and `yarn test` passed (run by `vibes-flow ceremony`)"],
    artifacts: pinned.length
      ? `Links pinned before the merge: ${pinned.map((p) => p.name).join(", ")}.`
      : "None.",
  });
  const url = createPr(root, branch, what ?? subjects[0] ?? branch, body, env);
  say(`pr: opened ${url}`);
  const number = Number(/\/pull\/(\d+)\s*$/.exec(url)?.[1]);
  return Number.isFinite(number) ? number : (readPr(root, branch, env).number ?? 0);
}
