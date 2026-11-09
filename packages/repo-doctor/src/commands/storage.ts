import { define } from "gunshi";
import { formatFindings } from "../finding.ts";
import { checkStorage } from "../storage/check.ts";

export default define({
  args: {
    json: { type: "boolean", description: "The report as JSON, for programs" },
    doc: { type: "string", description: "The tracked table, from the repo root (docs/storage.md)" },
  },
  run: ({ values }) => {
    const report = checkStorage(process.cwd(), { doc: values.doc });
    if (values.json) console.log(JSON.stringify(report, null, 2));
    else {
      if (report.findings.length > 0) console.log(formatFindings(report.findings));
      for (const s of report.skipped) console.log(`skipped ${s}`);
      const seen = Object.entries(report.counts)
        .map(([k, n]) => `${n} ${k}`)
        .join(", ");
      console.log(
        `storage: ${report.findings.length} findings; ${seen || "no assets"}; ${report.soleCopies.length} sole copies (never deleted by policy)`,
      );
    }
    if (report.findings.length > 0) process.exitCode = 1;
  },
});
