import { define } from "gunshi";
import { usage } from "../errors.ts";
import { ceremony } from "../features/ceremony/ceremony.ts";
import type { CeremonyResult } from "../features/ceremony/ceremony.ts";
import {
  type CeremonyMode,
  GITHUB_STEPS,
  progressLines,
  STEPS,
} from "../features/ceremony/progress.ts";
import { readRecord } from "../features/ceremony/resume.ts";
import { defaultMode, githubMode } from "../features/land/mode.ts";
import { readLandRecord } from "../features/land/record.ts";
import { run } from "./run.ts";

export default define({
  args: {
    merge: {
      type: "boolean",
      description:
        "Outside GitHub mode: from the ready-to-merge checkpoint, merge, clean up, release, --next",
    },
    checkpoint: {
      type: "boolean",
      description:
        "Outside GitHub mode: stop ready to merge, after the CI wait, until --merge (a repo sets publish.checkpoint in vibes.json to always stop)",
    },
    through: {
      type: "boolean",
      description:
        "Outside GitHub mode: run every step in one go and merge here, the default (overrides publish.checkpoint)",
    },
    next: { type: "string", description: "Cut this <type>/<slug> branch after the merge" },
    what: {
      type: "positional",
      required: false,
      description: "With --next: what the next branch is for",
    },
    "skip-version": {
      type: "boolean",
      description:
        "Outside GitHub mode: skip the version step (in GitHub mode CI versions on main, always)",
    },
    // The old spelling, kept working. Hidden: gunshi reads a `no-` key as the negation of
    // `version` (its own --version flag) and would print that flag's help on this line.
    "no-version": { type: "boolean", hidden: true },
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      if (values.next && !values.what)
        throw usage(
          '--next needs what the branch is for: vibes-flow ceremony --next <type>/<slug> "<what>"',
        );
      if (values.what && !values.next) throw usage("a description needs --next <type>/<slug>");
      if ([values.merge, values.through, values.checkpoint].filter(Boolean).length > 1)
        throw usage("give one of --merge, --through or --checkpoint");
      const mode: CeremonyMode = values.merge
        ? "merge"
        : values.checkpoint
          ? "checkpoint"
          : values.through
            ? "through"
            : defaultMode(root);
      const say = values.json ? undefined : (l: string) => console.error(l);
      if (githubMode(root) && (values.merge || values.through || values.checkpoint))
        say?.(
          "note: GitHub mode: the ceremony lands the PR itself; --merge, --through and --checkpoint do nothing",
        );
      let r;
      try {
        r = ceremony(root, {
          mode,
          version: !(values["skip-version"] || values["no-version"]),
          next: values.next ? { name: values.next, what: String(values.what) } : undefined,
          say,
        });
      } catch (error) {
        // Every stop shows where the ceremony is and the command that goes on.
        printProgress(root, mode);
        throw error;
      }
      if (values.json) return console.log(JSON.stringify(r));
      printProgress(root, mode, r);
      console.log(outcome(r));
    }),
});

/** The check boxes on stderr: where the ceremony stands, from its record (all done once merged). */
export function printProgress(
  root: string,
  mode: CeremonyMode = "through",
  r?: CeremonyResult,
): void {
  const github = githubMode(root);
  const done = r?.merged ? [...(github ? GITHUB_STEPS : STEPS)] : (readRecord(root)?.done ?? []);
  for (const line of progressLines(done, mode, github, readLandRecord(root)?.done))
    console.error(line);
}

/** The last line, on stdout: landed, merged, or at the checkpoint. */
export function outcome(r: CeremonyResult): string {
  const next = r.next ? `; now on ${r.next}` : "; on an up-to-date main";
  if (r.landed)
    return `done: ${r.branch} landed as PR #${r.pr}${r.landed.versionPr ? `, version PR #${r.landed.versionPr} merged and published` : ", nothing to version"}${next}`;
  const as = r.pr === undefined ? "into main locally (--no-ff)" : `as PR #${r.pr}`;
  if (r.merged) return `done: ${r.branch} merged ${as}${r.next ? `; now on ${r.next}` : ""}`;
  const ready =
    r.pr === undefined
      ? `${r.branch} passed its gates (local-only, no PR)`
      : `PR #${r.pr} is green`;
  return `ready to merge: ${ready}; stopped here because this repo asks for a checkpoint (publish.checkpoint) or --checkpoint was given. To go on: yarn vibes-flow ceremony --merge`;
}
