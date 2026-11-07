#!/usr/bin/env node
import { git } from "./git.ts";
import { findPackages } from "./packages.ts";
import { syncChangesets } from "./pending.ts";
import { release } from "./release.ts";
import { applyVersions, describePlan, planVersions } from "./version.ts";

const USAGE = `usage: vibes-publish <command>
  status                      what the version step would do (read only)
  changeset [--check]         bring .changeset/ up to date with the commits (--check: exit 1 if not)
  version [--dry-run] [--no-commit]
                              apply the changesets: versions, CHANGELOGs, one commit and tag per package
  release [--push]            tag untagged versions, run release:destinations, push only with --push`;

const [command, ...rest] = process.argv.slice(2);
const flags = new Set(rest);
const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
const say = (lines: readonly string[]): void => {
  for (const line of lines) console.log(line);
};

try {
  if (command === "status" || (command === "version" && flags.has("--dry-run"))) {
    const plan = planVersions(root);
    say(plan.length > 0 ? plan.map(describePlan) : ["nothing to version"]);
  } else if (command === "changeset") {
    const changed = syncChangesets(root, findPackages(root));
    if (flags.has("--check") && changed.length > 0) {
      say([`out of date: ${changed.join(", ")} (now rewritten)`]);
      process.exitCode = 1;
    } else say(changed.length > 0 ? changed.map((p) => `updated ${p}`) : ["changesets up to date"]);
  } else if (command === "version") {
    const plan = planVersions(root);
    say(
      plan.length > 0
        ? applyVersions(root, plan, { commit: !flags.has("--no-commit") })
        : ["nothing to version"],
    );
  } else if (command === "release") {
    say(release(root, { push: flags.has("--push") }));
  } else {
    console.error(USAGE);
    process.exitCode = 2;
  }
} catch (error) {
  console.error(`vibes-publish: ${(error as Error).message}`);
  process.exitCode = 1;
}
