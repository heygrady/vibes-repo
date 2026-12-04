import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { statusReport } from "../status.ts";

export default define({
  args: {
    markdown: {
      type: "boolean",
      description: "Markdown for a PR body or a CI job summary ($GITHUB_STEP_SUMMARY)",
    },
  },
  run: ({ values }) => {
    const report = statusReport(repoRoot(), { markdown: values.markdown });
    for (const line of report.warnings) console.error(`warning: ${line}`);
    console.log(report.text);
  },
});
