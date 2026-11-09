import { spawnSync } from "node:child_process";
import { define } from "gunshi";
import { formatFindings } from "@heygrady/repo-doctor";
import type { Finding } from "../finding.ts";
import { fixWorkspaces } from "../fix.ts";
import { looseCheck, RULES } from "../loose.ts";
import { config, folders, refuseMissing } from "./folders.ts";

const id = (f: Finding): string => `${f.rule} ${f.path} ${f.key ?? ""}`;

export default define({
  args: {
    folders,
    config,
    rule: {
      type: "string",
      multiple: true,
      description: "Fix only this rule (repeatable); any uv-* rule means the whole uv registration",
    },
    all: {
      type: "boolean",
      description: "Also apply the fixable warnings (tests-layout moves test files): a repo job",
    },
    "dry-run": { type: "boolean", description: "List what it would fix, and change nothing" },
    sync: {
      type: "boolean",
      negatable: true,
      default: true,
      description: "Run uv lock after a uv registration; --no-sync prints it",
    },
  },
  run: ({ values }) => {
    const root = process.cwd();
    const dirs = values.folders ?? [];
    const rules = values.rule ?? [];
    const unknown = rules.filter((r) => !(RULES as readonly string[]).includes(r));
    if (unknown.length > 0)
      throw new AggregateError(unknown.map((r) => new Error(`no such rule: ${r}`)));
    if (refuseMissing(root, dirs, values.config)) return;
    const before = looseCheck(root, dirs, values.config);
    // Only what the check shows (never baselined or off findings), and by default only the
    // errors: a bare `fix` does what the red needs. Warnings' fixes take --rule or --all.
    const shown = new Set(before.shown.map(id));
    const select = (f: Finding): boolean =>
      shown.has(id(f)) && (values.all === true || rules.length > 0 || f.severity === "error");
    const targets = before.shown.filter((f) => f.fixable && select(f));
    if (values["dry-run"]) {
      console.log(
        targets.length === 0
          ? "pkg-doctor: nothing to fix"
          : `pkg-doctor: would fix ${targets.length}:\n${formatFindings(targets)}`,
      );
      return;
    }
    const result = fixWorkspaces(root, dirs, () => false, rules, select);
    const fixed = result.filter((f) => f.fixable);
    const kept = result.filter((f) => !f.fixable);
    if (kept.length > 0) console.log(`pkg-doctor: left in place:\n${formatFindings(kept)}\n`);
    console.log(
      fixed.length === 0
        ? "pkg-doctor: nothing to fix"
        : `pkg-doctor: fixed ${fixed.length}:\n${formatFindings(fixed)}`,
    );
    // A manifest edit leaves its lock right in the same change (toolchain dependencies.md).
    if (fixed.some((f) => f.rule.startsWith("uv-"))) {
      if (!values.sync) console.log("next: uv lock");
      else if (spawnSync("uv", ["lock"], { cwd: root, stdio: "inherit" }).status !== 0) {
        console.error("pkg-doctor: uv lock failed; the manifest change is kept");
        process.exitCode = 1;
      }
    }
    const left = looseCheck(root, dirs, values.config).shown;
    if (left.length > 0)
      console.log(`\nstill to do by hand (package-doctor skill):\n${formatFindings(left)}`);
  },
});
