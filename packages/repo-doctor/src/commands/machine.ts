import { define } from "gunshi";
import { formatFindings } from "../finding.ts";
import { pruneAgy } from "../machine/agy.ts";
import { checkMachine, gib } from "../machine/check.ts";
import { pruneClaudeTemp } from "../machine/claude-temp.ts";
import { CODEX_MAX, pruneCodex } from "../machine/codex.ts";
import { thisMachine } from "../machine/system.ts";

export default define({
  args: {
    json: { type: "boolean", description: "The check as JSON, for programs" },
    prune: {
      type: "boolean",
      description: "List what is older than 7 days and would go (a dry run without --apply)",
    },
    apply: {
      type: "boolean",
      description: "With --prune: delete it, through agy's and Codex's own commands",
    },
    "claude-temp": {
      type: "boolean",
      description: "With --prune --apply: also delete idle folders in Claude's temp folder",
    },
    "codex-max": {
      type: "number",
      default: CODEX_MAX,
      description: "With --prune: the most Codex threads to delete in one run",
    },
  },
  run: ({ values }) => {
    const m = thisMachine();
    if (values.prune) {
      const apply = values.apply ?? false;
      const steps = [
        () => pruneAgy(m, apply),
        () => pruneCodex(m, apply, values["codex-max"]),
        () => pruneClaudeTemp(m, apply && (values["claude-temp"] ?? false)),
      ];
      for (const step of steps) {
        const { lines, failed } = step();
        for (const line of lines) console.log(line);
        if (failed) process.exitCode = 1;
      }
      return;
    }
    const report = checkMachine(m);
    if (values.json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    for (const p of report.places)
      console.log(`${p.name.padEnd(22)} ${gib(p.bytes).padStart(9)}  ${p.old}  ${p.path}`);
    if (report.findings.length > 0) console.log(formatFindings(report.findings));
    console.log(`machine: ${report.findings.length} warning(s)`);
  },
});
