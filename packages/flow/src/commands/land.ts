import { define } from "gunshi";
import { landPr, type LandResult } from "../features/land/land-pr.ts";
import { readLandRecord } from "../features/land/record.ts";
import { landProgress } from "../features/land/steps.ts";
import { run } from "./run.ts";

export default define({
  args: {
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      const say = values.json ? undefined : (l: string) => console.error(l);
      let r;
      try {
        r = landPr(root, { say });
      } catch (error) {
        // Every stop shows where the landing is and the command that goes on.
        const record = readLandRecord(root);
        if (record) for (const line of landProgress(record.done)) console.error(line);
        throw error;
      }
      if (values.json) return console.log(JSON.stringify(r));
      console.log(landOutcome(r));
    }),
});

/** The last line, on stdout. */
export function landOutcome(r: LandResult): string {
  if (r.steps.length === 0) return "nothing to land";
  const what = r.branch ? `${r.branch} landed as PR #${r.pr}` : "the version PR landed";
  const version = r.versionPr
    ? `, version PR #${r.versionPr} merged and published`
    : ", nothing to version";
  return `done: ${what}${r.branch ? version : ""}; on an up-to-date main. Next: yarn vibes-flow branch <type>/<slug> "<what>"`;
}
