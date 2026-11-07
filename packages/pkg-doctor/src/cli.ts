#!/usr/bin/env node
import {
  checkWorkspaces,
  createWorkspace,
  fixWorkspaces,
  formatFindings,
  type PackageKind,
  planWorkspace,
  TEMPLATES,
} from "./index.ts";

// The repo is where the command runs (yarn runs bins from the repo root), not where this file is.
const root = process.cwd();
const [command = "check", ...rest] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = rest.indexOf(name);
  return i === -1 ? undefined : rest[i + 1];
};
// Only -d / --description take a value; --dry-run and --list stand alone.
const valued = new Set(["-d", "--description"]);
const paths = rest.filter((arg, i) => !arg.startsWith("-") && !valued.has(rest[i - 1] ?? ""));

if (command === "new") {
  const [kind, dir] = paths;
  if (rest.includes("--list")) {
    for (const [k, what] of Object.entries(TEMPLATES)) console.log(`${k}  ${what}`);
  } else if ((kind !== "py" && kind !== "ts") || !dir) {
    console.error(
      'usage: pkg-doctor new <py|ts> <packages|tools|apps>/<name> -d "what it owns" [--dry-run]\n       pkg-doctor new --list',
    );
    process.exit(2);
  } else if (rest.includes("--dry-run")) {
    const plan = planWorkspace(root, kind, dir, flag("-d") ?? flag("--description") ?? "");
    console.log(`would create ${dir} (${plan.name}), writing nothing:`);
    for (const f of plan.files) console.log(`  ${f.path}`);
    if (plan.registersWithUv)
      console.log("  pyproject.toml: uv member, root dependency, uv source");
  } else {
    const name = createWorkspace(
      root,
      kind as PackageKind,
      dir,
      flag("-d") ?? flag("--description") ?? "",
    );
    console.log(
      `created ${dir} (${name}). Next: ${kind === "py" ? "uv sync" : "yarn"}, add its ownership-map row, yarn check.`,
    );
  }
} else if (command === "fix") {
  const result = fixWorkspaces(root, paths);
  const fixed = result.filter((f) => f.fixable);
  const kept = result.filter((f) => !f.fixable);
  if (kept.length > 0) console.log(`pkg-doctor: left in place:\n${formatFindings(kept)}\n`);
  console.log(
    fixed.length === 0
      ? "pkg-doctor: nothing to fix"
      : `pkg-doctor: fixed ${fixed.length}:\n${formatFindings(fixed)}`,
  );
  const left = checkWorkspaces(root, paths);
  if (left.length > 0)
    console.log(`\nstill to do by hand (package-doctor skill):\n${formatFindings(left)}`);
} else {
  const findings = checkWorkspaces(root, command === "check" ? paths : [command, ...paths]);
  const errors = findings.filter((f) => f.severity === "error").length;
  if (findings.length === 0) console.log("pkg-doctor: ok");
  else {
    console.log(formatFindings(findings));
    console.log(
      `\npkg-doctor: ${errors} error(s), ${findings.length - errors} warning(s). See the package-doctor skill.`,
    );
  }
  if (errors > 0) process.exitCode = 1;
}
