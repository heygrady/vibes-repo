import { define } from "gunshi";
import { usage } from "../errors.ts";
import { ceremony } from "../features/ceremony/ceremony.ts";
import type { CeremonyResult } from "../features/ceremony/ceremony.ts";
import { type CeremonyMode, progressLines, STEPS } from "../features/ceremony/progress.ts";
import { readRecord } from "../features/ceremony/resume.ts";
import { run } from "./run.ts";

export default define({
  args: {
    merge: {
      type: "boolean",
      description:
        "Only when auto-merge could not be armed: from the ready-to-merge checkpoint, merge, clean up, release, --next. Run it in the session that holds the owner's approval (the main session, not a subagent)",
    },
    through: {
      type: "boolean",
      description:
        "Run every step in one go and merge here, with no auto-merge (the CI wait, no checkpoint)",
    },
    next: { type: "string", description: "Cut this <type>/<slug> branch after the merge" },
    what: {
      type: "positional",
      required: false,
      description: "With --next: what the next branch is for",
    },
    "skip-version": {
      type: "boolean",
      description: "Skip the version step (it versions what the changesets compute by default)",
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
      if (values.merge && values.through) throw usage("give --merge or --through, not both");
      const mode: CeremonyMode = values.merge ? "merge" : values.through ? "through" : "checkpoint";
      const say = values.json ? undefined : (l: string) => console.error(l);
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
  mode: CeremonyMode = "checkpoint",
  r?: CeremonyResult,
): void {
  const record = readRecord(root);
  const lines = r?.merged
    ? progressLines(STEPS, mode, r.path)
    : progressLines(record?.done ?? [], mode, record?.merge, record?.why);
  for (const line of lines) console.error(line);
}

/** The last line, on stdout: merged, armed, or at the checkpoint. */
export function outcome(r: CeremonyResult): string {
  if (r.merged)
    return `done: ${r.branch} merged as PR #${r.pr}${r.next ? `; now on ${r.next}` : ""}`;
  if (r.armed)
    return `armed: GitHub merges PR #${r.pr} when the checks pass; nobody merges by hand. Then: yarn vibes-flow finish (pull main, clean up, release), or yarn vibes-flow branch for the next work`;
  return `ready to merge: PR #${r.pr} is green. Next, in the session that holds the owner's approval: yarn vibes-flow ceremony --merge`;
}
