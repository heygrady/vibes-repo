#!/usr/bin/env node
import { checkRepo, formatViolations } from "./index.ts";

// The repo being checked is where the command runs (yarn runs bins from the repo root), not
// where this file lives: customers reach it through a link.
const root = process.argv[2] ?? process.cwd();
const violations = checkRepo(root).toSorted((a, b) => a.severity.localeCompare(b.severity));
const errors = violations.filter((v) => v.severity === "error").length;
const warnings = violations.length - errors;
if (violations.length === 0) {
  console.log("code rules: ok");
} else {
  console.log(formatViolations(violations));
  console.log(
    `\ncode rules: ${errors} error(s), ${warnings} warning(s). See the code-organization skill.`,
  );
  if (errors > 0) process.exitCode = 1;
}
