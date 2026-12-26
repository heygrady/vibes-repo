import { define } from "gunshi";
import { formatFindings } from "../finding.ts";
import { applyBackupScope, backupScopeFindings, tmutilRunner } from "../storage/backup-scope.ts";
import { checkStorage } from "../storage/check.ts";
import { expireStorage } from "../storage/expire.ts";
import { initWorkAssets } from "../storage/init.ts";
import { measureFolders, recordSize } from "../storage/size-note.ts";
import { smallFilesFindings } from "../storage/small-files.ts";
import { uvCacheFindings } from "../storage/uv-cache.ts";
import { worktreeLines, worktrees } from "../storage/worktrees.ts";
import { yarnCacheFindings } from "../storage/yarn-cache.ts";

export default define({
  args: {
    json: { type: "boolean", description: "The report as JSON, for programs" },
    doc: { type: "string", description: "The tracked table, from the repo root (docs/storage.md)" },
    "apply-backup-scope": {
      type: "boolean",
      description:
        "Exclude the rebuildable folders from Time Machine (tmutil addexclusion), then report",
    },
    init: {
      type: "boolean",
      description:
        "Scaffold missing asset.json (scratch, 3-day lease) on folders under .local/work/, then report",
    },
    expire: {
      type: "boolean",
      description:
        "List expired scratch assets that can be removed (dry run by default; pass --apply to delete)",
    },
    apply: {
      type: "boolean",
      description: "With --expire: actually delete the expired scratch folders",
    },
    "include-weights": {
      type: "boolean",
      description: "With --expire: include expired scratch folders holding model weights",
    },
    "save-to": {
      type: "string",
      description:
        "With --expire: save each folder to this rclone path and check it there before deleting",
    },
    "save-roms-to": {
      type: "string",
      description:
        "With --save-to: the rclone path (a NAS) for a folder with a game ROM; without it, it stays",
    },
    verbose: { type: "boolean", description: "Say when the backup scope is skipped" },
  },
  run: ({ values }) => {
    const repo = process.cwd();
    if (values.expire) {
      const res = expireStorage(repo, {
        doc: values.doc,
        apply: values.apply,
        includeWeights: values["include-weights"],
        saveTo: values["save-to"],
        saveRomsTo: values["save-roms-to"],
      });
      const trees = worktrees(repo, { apply: values.apply });
      if (res.skipped.some((s) => s.failed) || trees.some((t) => t.failed)) process.exitCode = 1;
      if (values.json) {
        console.log(JSON.stringify({ ...res, worktrees: trees }, null, 2));
        return;
      }
      const verb = res.applied ? "deleted" : "would delete";
      for (const item of res.removed) {
        const gib = (item.bytes / 2 ** 30).toFixed(2);
        console.log(
          `${verb} ${item.path} (${gib} GiB${item.until ? `, lease ended ${item.until}` : ""}${item.overBudget ? ", project over its budget" : ""})${item.savedTo ? `, saved as ${item.savedTo}` : ""}`,
        );
      }
      for (const item of res.skipped) {
        const size = item.bytes === undefined ? "" : ` (${(item.bytes / 2 ** 30).toFixed(2)} GiB)`;
        console.log(`skipped ${item.path}${size}: ${item.reason}`);
      }
      for (const line of worktreeLines(trees, res.applied)) console.log(line);
      if (res.project) {
        const [size, budget] = [res.project.bytes, res.project.budget].map((b) =>
          (b / 2 ** 30).toFixed(1),
        );
        const rest = res.project.bytes > res.project.budget ? "still over" : "within budget";
        console.log(`project: ${size} GiB of ${budget} GiB, ${rest}`);
        if (res.applied) recordSize(repo, res.project, measureFolders(repo));
      }
      const totalGib = (res.bytesFreed / 2 ** 30).toFixed(2);
      console.log(
        `expire (${res.applied ? "applied" : "dry-run"}): ${res.removed.length} folder(s), ${totalGib} GiB, ${res.skipped.length} skipped`,
      );
      return;
    }
    const runner = tmutilRunner();
    const note: string[] = [];
    if (values.init) {
      const created = initWorkAssets(repo);
      for (const p of created) note.push(`initialized asset.json (scratch, 3d lease): ${p}`);
    }
    if (values["apply-backup-scope"]) {
      const done = applyBackupScope(repo, runner, { doc: values.doc });
      for (const p of done) note.push(`excluded from Time Machine: ${p}`);
    }
    const report = checkStorage(repo, { doc: values.doc });
    const backup = backupScopeFindings(repo, report, runner);
    const smallFiles = smallFilesFindings(repo, report, { note: (line) => note.push(line) });
    if (!runner.available && values.verbose)
      note.push("backup scope: no tmutil on this machine; nothing to check");
    const caches = [...uvCacheFindings(repo), ...yarnCacheFindings(repo)];
    const findings = [...report.findings, ...backup, ...smallFiles, ...caches];
    const trees = worktrees(repo);
    if (values.json) {
      const out = { ...report, assets: undefined, findings, worktrees: trees };
      console.log(JSON.stringify(out, null, 2));
    } else {
      for (const n of note) console.log(n);
      if (findings.length > 0) console.log(formatFindings(findings));
      for (const s of report.skipped) console.log(`skipped ${s}`);
      for (const line of worktreeLines(trees, false)) console.log(line);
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
