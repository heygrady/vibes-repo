import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { formatStatus, status } from "../status.ts";

export default define({
  args: {
    json: { type: "boolean", description: "Print the report as one JSON document, for programs" },
  },
  run: ({ values }) => {
    const root = repoRoot(process.cwd());
    if (!root) {
      console.error("vibes-flow: not in a git repository");
      process.exitCode = 1;
      return;
    }
    const report = status(root);
    console.log(values.json ? JSON.stringify(report, null, 2) : formatStatus(report).join("\n"));
  },
});
