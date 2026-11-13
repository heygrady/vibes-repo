import { define } from "gunshi";
import { formatFindings } from "../finding.ts";
import { applyBackupScope, backupScopeFindings, tmutilRunner } from "../storage/backup-scope.ts";
import { checkStorage } from "../storage/check.ts";

export default define({
  args: {
    json: { type: "boolean", description: "The report as JSON, for programs" },
    doc: { type: "string", description: "The tracked table, from the repo root (docs/storage.md)" },
    "apply-backup-scope": {
      type: "boolean",
      description:
        "Exclude the rebuildable folders from Time Machine (tmutil addexclusion), then report",
    },
    verbose: { type: "boolean", description: "Say when the backup scope is skipped" },
  },
  run: ({ values }) => {
    const repo = process.cwd();
    const runner = tmutilRunner();
    const note: string[] = [];
    if (values["apply-backup-scope"]) {
      const done = applyBackupScope(repo, runner, { doc: values.doc });
      for (const p of done) note.push(`excluded from Time Machine: ${p}`);
    }
    const report = checkStorage(repo, { doc: values.doc });
    const backup = backupScopeFindings(repo, report, runner);
    if (!runner.available && values.verbose)
      note.push("backup scope: no tmutil on this machine; nothing to check");
    const findings = [...report.findings, ...backup];
    if (values.json) {
      console.log(JSON.stringify({ ...report, assets: undefined, findings }, null, 2));
    } else {
      for (const n of note) console.log(n);
      if (findings.length > 0) console.log(formatFindings(findings));
      for (const s of report.skipped) console.log(`skipped ${s}`);
      const seen = Object.entries(report.counts)
        .map(([k, n]) => `${n} ${k}`)
        .join(", ");
      console.log(
        `storage: ${findings.length} findings (${backup.length} backup scope, warnings); ${seen || "no assets"}; ${report.soleCopies.length} sole copies (never deleted by policy)`,
      );
    }
    if (findings.some((f) => f.severity === "error")) process.exitCode = 1;
  },
});
