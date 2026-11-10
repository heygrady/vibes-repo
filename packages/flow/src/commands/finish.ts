import { define } from "gunshi";
import { RefusalError } from "../errors.ts";
import { armedRecord } from "../features/ceremony/auto-merge.ts";
import { ceremony } from "../features/ceremony/ceremony.ts";
import { readRecord } from "../features/ceremony/resume.ts";
import { finish } from "../features/finish/finish.ts";
import { currentBranch } from "../git.ts";
import { outcome, printProgress } from "./ceremony.ts";
import { run } from "./run.ts";

export default define({
  args: {
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      const say = values.json ? undefined : (l: string) => console.error(l);
      // Armed: GitHub merges on green; finish carries the ceremony on once it has (pull, clean up,
      // release, --next), and refuses (`armed`) until then.
      if (armedRecord(root)) {
        let r;
        try {
          r = ceremony(root, { requireMerged: true, say });
        } catch (error) {
          if (!values.json) printProgress(root);
          throw error;
        }
        if (values.json) return console.log(JSON.stringify(r));
        printProgress(root, "checkpoint", r);
        return console.log(outcome(r));
      }
      const record = readRecord(root);
      if (record && record.branch === currentBranch(root))
        throw new RefusalError(
          ["ceremony-state"],
          `a ceremony is open for ${record.branch}: merge with \`vibes-flow ceremony --merge\`, which also runs the release steps and --next`,
        );
      const r = finish(root, { say });
      if (values.json) console.log(JSON.stringify(r));
      else
        console.log("next: you are on a fresh main; open the next branch with `vibes-flow branch`");
    }),
});
