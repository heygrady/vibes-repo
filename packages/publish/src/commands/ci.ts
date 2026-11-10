import { define } from "gunshi";
import { ci } from "../ci.ts";
import { repoRoot } from "../git.ts";

export default define({
  args: {
    "dry-run": { type: "boolean", description: "Say what it would do and touch nothing" },
  },
  run: ({ values }) => {
    ci(repoRoot(), { dryRun: values["dry-run"], say: (line) => console.log(line), stream: true });
  },
});
