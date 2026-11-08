import { define } from "gunshi";
import { ghDoctor, offCount, renderReport, spawnRunner } from "../gh/index.ts";

export default define({
  args: {
    repo: { type: "string", description: "owner/name (default: the repo gh finds from here)" },
    json: { type: "boolean", description: "Print JSON, for programs" },
  },
  run: ({ values }) => {
    // Read-only: only `gh` reads and `yarn npm whoami` run, and nothing is changed.
    const report = ghDoctor(spawnRunner, process.cwd(), values.repo);
    console.log(values.json ? JSON.stringify(report, null, 2) : renderReport(report));
    if (offCount(report) > 0) process.exitCode = 1;
  },
});
