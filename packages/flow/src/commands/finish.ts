import { define } from "gunshi";
import { RefusalError } from "../errors.ts";
import { readRecord } from "../features/ceremony/resume.ts";
import { finish } from "../features/finish/finish.ts";
import { currentBranch } from "../git.ts";
import { run } from "./run.ts";

export default define({
  args: {
    json: { type: "boolean", description: "Print the result as JSON, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      const record = readRecord(root);
      if (record && record.branch === currentBranch(root))
        throw new RefusalError(
          ["ceremony-state"],
          `a ceremony is open for ${record.branch}: merge with \`vibes-flow ceremony --merge\`, which also runs the release steps and --next`,
        );
      const r = finish(root, { say: values.json ? undefined : (l) => console.error(l) });
      if (values.json) console.log(JSON.stringify(r));
      else
        console.log("next: you are on a fresh main; open the next branch with `vibes-flow branch`");
    }),
});
