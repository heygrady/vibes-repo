import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import type { Finding } from "../finding.ts";
import { APP_TOKEN_ACTION, mintsAppToken, stripComments } from "../gh/checks.ts";

export const CI_WORKFLOW = ".github/workflows/ci.yml";
export const RELEASE_WORKFLOW = ".github/workflows/release.yml";

function warn(key: string, message: string, path = CI_WORKFLOW): Finding {
  return {
    rule: "ci-workflow",
    severity: "warning",
    path,
    key,
    message,
    fixable: false,
  };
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
 * `ci-workflow`: `ci.yml` stays the same shape in every repo, and lean (toolchain skill,
 * references/ci.md, "Lean CI"): it runs on pull requests only, never again on a push to `main`
 * (key `pr-only`), and has a `timeout-minutes` (key `timeout`). It runs the build when the root
 * `package.json` has a `build` script (a TS package added later would otherwise go unbuilt in
 * CI), and, when `vibes.json` says the repo versions (`publish.strategy` is not `none`), it
 * prints the pending versions into the job summary (`yarn vibes-publish status --markdown >>
 * "$GITHUB_STEP_SUMMARY"`) on a full clone (`fetch-depth: 0`: a shallow one has no tags).
 * A repo without a `ci.yml` is not this rule's business. A `release.yml` that runs
 * `vibes-publish ci` mints the release App's token for the version PR (`checkReleaseToken`).
 */
export function checkCiWorkflow(root: string): Finding[] {
  return [...checkCi(root), ...checkReleaseToken(root), ...checkReleaseLean(root)];
}

/** The workflow's `on:` block: from `on:` to the next top-level key. */
function triggers(text: string): string {
  const m = /^(?:on|"on"|'on'):.*(?:\n(?:[ \t]+.*|[ \t]*))*/m.exec(text);
  return m?.[0] ?? "";
}

/**
 * Keys `release-paths` and `uv-cache`: a `release.yml` that runs `vibes-publish ci` runs once
 * per ceremony, so only on a push that changes a CHANGELOG.md (the ceremony's version step writes
 * one per bump; a merge that versioned nothing has nothing to tag or publish), and it saves no uv
 * cache (it installs no Python packages, so it would save an empty one under the key CI restores,
 * and CI would never fill it).
 */
function checkReleaseLean(root: string): Finding[] {
  const path = join(root, RELEASE_WORKFLOW);
  if (!existsSync(path)) return [];
  const text = stripComments(readFileSync(path, "utf8"));
  if (!/vibes-publish ci\b/.test(text)) return [];
  const out: Finding[] = [];
  if (!/^\s+paths:[^\n]*CHANGELOG\.md/m.test(triggers(text)))
    out.push(
      warn(
        "release-paths",
        'release.yml runs on every push to main, but only a merge that versioned has anything to release (one release run per ceremony). Give its push trigger `paths: ["**/CHANGELOG.md"]`.',
        RELEASE_WORKFLOW,
      ),
    );
  if (/setup-uv@/.test(text) && !/enable-cache:\s*false\b/.test(text))
    out.push(
      warn(
        "uv-cache",
        "release.yml's setup-uv caches (its default on GitHub's runners): the job installs no Python packages, so it saves an empty cache under the key CI restores, and CI never fills it. Give setup-uv `with: enable-cache: false`.",
        RELEASE_WORKFLOW,
      ),
    );
  return out;
}

const FROM_STEP = String.raw`\$\{\{\s*steps\.[\w-]+\.outputs\.token\s*\}\}`;

/**
 * Key `app-token`: a `release.yml` that runs `vibes-publish ci` opens the version PR with a GitHub
 * App installation token (`actions/create-github-app-token`), passed to `actions/checkout` as
 * `token` (the pushes) and to the step as `GH_TOKEN` (the `gh` calls). With `GITHUB_TOKEN` the
 * version PR's CI never runs, so `main` cannot require `check-test` (gh-repo skill, the release App).
 */
function checkReleaseToken(root: string): Finding[] {
  const path = join(root, RELEASE_WORKFLOW);
  if (!existsSync(path)) return [];
  const raw = readFileSync(path, "utf8");
  const text = stripComments(raw);
  if (!/vibes-publish ci\b/.test(text)) return [];
  const how = `Mint one with \`uses: ${APP_TOKEN_ACTION}@v3\` (\`app-id: \${{ vars.RELEASE_APP_ID }}\`, \`private-key: \${{ secrets.RELEASE_APP_KEY }}\`) and pass its \`steps.<id>.outputs.token\` to actions/checkout as \`token\` and to the \`vibes-publish ci\` step as \`GH_TOKEN\` (gh-repo skill, the release App).`;
  if (!mintsAppToken(raw))
    return [
      warn(
        "app-token",
        `release.yml opens the version PR with GITHUB_TOKEN, so that PR's CI never runs and main cannot require check-test. ${how}`,
        RELEASE_WORKFLOW,
      ),
    ];
  const off = [
    ...(new RegExp(`^\\s+token:\\s*${FROM_STEP}`, "m").test(text) ? [] : ["checkout's token"]),
    ...(new RegExp(`GH_TOKEN:\\s*${FROM_STEP}`).test(text) ? [] : ["GH_TOKEN"]),
  ];
  if (off.length === 0) return [];
  return [
    warn(
      "app-token",
      `release.yml mints a GitHub App token but ${off.join(" and ")} ${off.length > 1 ? "are" : "is"} not it, so the version PR still goes out with GITHUB_TOKEN. ${how}`,
      RELEASE_WORKFLOW,
    ),
  ];
}

function checkCi(root: string): Finding[] {
  const path = join(root, CI_WORKFLOW);
  if (!existsSync(path)) return [];
  const text = stripComments(readFileSync(path, "utf8"));
  const out: Finding[] = [];
  if (/^\s+push:/m.test(triggers(text)))
    out.push(
      warn(
        "pr-only",
        "ci.yml runs on a push: main takes changes only by a merged PR that passed this gate, so a run on main repeats it (a third of all CI minutes, stock-vibes 2026-12). Trigger on `pull_request` and `workflow_dispatch` only.",
      ),
    );
  if (!/timeout-minutes:/.test(text))
    out.push(
      warn(
        "timeout",
        "ci.yml has no timeout-minutes: a stuck run or a source build (a Python pin ahead of its wheels) spends minutes until GitHub's 6-hour limit. Give the job `timeout-minutes: 10` (a few times a full run).",
      ),
    );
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
