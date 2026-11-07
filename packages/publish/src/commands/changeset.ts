import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { findPackages } from "../packages.ts";
import { syncChangesets } from "../pending.ts";

export default define({
  args: {
    check: {
      type: "boolean",
      description: "Exit 1 if .changeset/ was out of date (it is rewritten)",
    },
  },
  run: ({ values }) => {
    const root = repoRoot();
    const changed = syncChangesets(root, findPackages(root));
    if (values.check && changed.length > 0) {
      console.log(`out of date: ${changed.join(", ")} (now rewritten)`);
      process.exitCode = 1;
    } else
      console.log(
        changed.length > 0
          ? changed.map((p) => `updated ${p}`).join("\n")
          : "changesets up to date",
      );
  },
});
