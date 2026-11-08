import { define } from "gunshi";
import { formatStatus, status } from "../status.ts";
import { run } from "./run.ts";

export default define({
  args: {
    json: { type: "boolean", description: "Print the report as one JSON document, for programs" },
  },
  run: ({ values }) =>
    run((root) => {
      const report = status(root);
      console.log(values.json ? JSON.stringify(report, null, 2) : formatStatus(report).join("\n"));
    }),
});
