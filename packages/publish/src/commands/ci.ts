import { define } from "gunshi";
import { ci } from "../ci.ts";
import { repoRoot } from "../git.ts";

export default define({
  args: {
    "dry-run": { type: "boolean", description: "Say what it would do and touch nothing" },
    "skip-verify": {
      type: "boolean",
      description: "Skip packed artifact verification before publishing",
    },
  },
  run: ({ values }) => {
    ci(repoRoot(), {
      dryRun: values["dry-run"],
      verify: !values["skip-verify"],
      say: (line) => console.log(line),
      stream: true,
    });
  },
});
