import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import type { Finding } from "../finding.ts";

export const CI_WORKFLOW = ".github/workflows/ci.yml";

function warn(key: string, message: string): Finding {
  return {
    rule: "ci-workflow",
    severity: "warning",
    path: CI_WORKFLOW,
    key,
    message,
    fixable: false,
  };
}

/** The workflow without its comments, so a step named only in prose does not count. */
function stripComments(text: string): string {
  return text
    .split("\n")
    .map((l) => l.replace(/(^|\s)#.*$/, ""))
    .join("\n");
}

function rootHasBuild(root: string): boolean {
  const path = join(root, "package.json");
  if (!existsSync(path)) return false;
  try {
    const scripts = (JSON.parse(readFileSync(path, "utf8")) as { scripts?: Record<string, string> })
      .scripts;
    return typeof scripts?.build === "string";
  } catch {
    return false;
  }
}

/**
 * `ci-workflow`: `ci.yml` stays the same shape in every repo. It runs the build when the root
 * `package.json` has a `build` script (a TS package added later would otherwise go unbuilt in
 * CI), and, when `vibes.json` says the repo versions (`publish.strategy` is not `none`), it
 * prints the pending versions into the job summary (`yarn vibes-publish status --markdown >>
 * "$GITHUB_STEP_SUMMARY"`) on a full clone (`fetch-depth: 0`: a shallow one has no tags).
 * A repo without a `ci.yml` is not this rule's business.
 */
export function checkCiWorkflow(root: string): Finding[] {
  const path = join(root, CI_WORKFLOW);
  if (!existsSync(path)) return [];
  const text = stripComments(readFileSync(path, "utf8"));
  const out: Finding[] = [];
  if (rootHasBuild(root) && !/\b(?:yarn|npm|pnpm|vp)\b[^\n]*\bbuild\b/.test(text))
    out.push(
      warn(
        "build",
        "the root package.json has a build script but ci.yml never builds. Add a step `run: yarn build` after `yarn test`.",
      ),
    );
  const strategy = vibesConfigOrUndefined(root)?.publish.strategy;
  if (strategy !== undefined && strategy !== "none") {
    if (!/vibes-publish status\b[^\n]*--markdown[^\n]*GITHUB_STEP_SUMMARY/.test(text))
      out.push(
        warn(
          "summary",
          `publish.strategy is ${strategy} but ci.yml prints no pending versions. Add a step \`run: yarn vibes-publish status --markdown >> "$GITHUB_STEP_SUMMARY"\`.`,
        ),
      );
    if (!/fetch-depth:\s*0\b/.test(text))
      out.push(
        warn(
          "fetch-depth",
          "publish.strategy versions but ci.yml's checkout is shallow: the pending-versions summary finds no tags. Give actions/checkout `with: fetch-depth: 0`.",
        ),
      );
  }
  return out;
}
