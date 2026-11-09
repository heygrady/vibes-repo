import { define } from "gunshi";
import { usage } from "../errors.ts";
import { ceremony } from "../features/ceremony/ceremony.ts";
import { type CeremonyMode, progressLines, STEPS } from "../features/ceremony/progress.ts";
import { readRecord } from "../features/ceremony/resume.ts";
import { run } from "./run.ts";

export default define({
  args: {
    merge: {
      type: "boolean",
      description:
        "From the ready-to-merge checkpoint: merge, clean up, release, --next. Run it in the session that holds the owner's approval (the main session, not a subagent)",
    },
    through: {
      type: "boolean",
      description: "Run every step in one go, the merge included (no checkpoint)",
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
        for (const line of progressLines(readRecord(root)?.done ?? [], mode)) console.error(line);
        throw error;
      }
      if (values.json) return console.log(JSON.stringify(r));
      const done = r.merged ? STEPS : (readRecord(root)?.done ?? []);
      for (const line of progressLines(done, mode)) console.error(line);
      console.log(
        r.merged
          ? `done: ${r.branch} merged as PR #${r.pr}${r.next ? `; now on ${r.next}` : ""}`
          : `ready to merge: PR #${r.pr} is green. Next, in the session that holds the owner's approval: yarn vibes-flow ceremony --merge`,
      );
    }),
});
