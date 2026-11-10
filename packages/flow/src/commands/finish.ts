import { define } from "gunshi";
import { RefusalError } from "../errors.ts";
import { readRecord } from "../features/ceremony/resume.ts";
import { finish } from "../features/finish/finish.ts";
import { landPr } from "../features/land/land-pr.ts";
import { githubMode } from "../features/land/mode.ts";
import { currentBranch } from "../git.ts";
import { landOutcome } from "./land.ts";
import { run } from "./run.ts";

export default define({
  args: {
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      const say = values.json ? undefined : (l: string) => console.error(l);
      const record = readRecord(root);
      const github = githubMode(root);
      if (record && record.branch === currentBranch(root))
        throw new RefusalError(
          ["ceremony-state"],
          github
            ? `a ceremony is open for ${record.branch}: rerun \`vibes-flow ceremony\`, which lands it and runs --next`
            : `a ceremony is open for ${record.branch}: merge with \`vibes-flow ceremony --merge\`, which also runs the release steps and --next`,
        );
      // GitHub mode: finishing a PR is landing it (the version PR CI opens included).
      if (github) {
        const r = landPr(root, { say });
        return console.log(values.json ? JSON.stringify(r) : landOutcome(r));
      }
      const r = finish(root, { say });
      if (values.json) console.log(JSON.stringify(r));
      else
        console.log("next: you are on a fresh main; open the next branch with `vibes-flow branch`");
    }),
});
