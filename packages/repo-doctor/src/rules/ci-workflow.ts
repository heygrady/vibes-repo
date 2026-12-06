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

/** A uv workspace at the root: Python tests that `test-impacted` can cut to what a PR reaches. */
function rootHasUvWorkspace(root: string): boolean {
  const path = join(root, "pyproject.toml");
  return existsSync(path) && /^\[tool\.uv\.workspace\]/m.test(readFileSync(path, "utf8"));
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
 * (key `pr-only`), and has a `timeout-minutes` (key `timeout`). A repo with a uv workspace runs
 * only the Python tests a PR reaches (`test:py:changed`, key `py-changed`). It runs the build when the root
 * `package.json` has a `build` script (a TS package added later would otherwise go unbuilt in
 * CI), and, when `vibes.json` says the repo versions (`publish.strategy` is not `none`), it
 * prints the pending versions into the job summary (`yarn vibes-publish status --markdown >>
 * "$GITHUB_STEP_SUMMARY"`) on a full clone (`fetch-depth: 0`: a shallow one has no tags).
 * A repo without a `ci.yml` is not this rule's business. A `release.yml` that runs
 * `vibes-publish ci` uses GITHUB_TOKEN with `contents: write`, not the release App (`checkReleaseToken`).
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

/**
 * Key `app-token`: a `release.yml` that runs `vibes-publish ci` uses the workflow's own
 * `GITHUB_TOKEN`, with job permissions `contents: write` (the tag push, `gh release create`) and
 * `packages: write` (GitHub Packages). The release GitHub App was there so the version PR's CI
 * would run; there is no version PR any more and no workflow runs on a tag, so its token buys
 * nothing (ADR 0004, Consequences; owner, 2026-12-06). Flags a workflow that still mints it, and
 * one with no `contents: write` (the tags and Releases would fail).
 */
function checkReleaseToken(root: string): Finding[] {
  const path = join(root, RELEASE_WORKFLOW);
  if (!existsSync(path)) return [];
  const raw = readFileSync(path, "utf8");
  const text = stripComments(raw);
  if (!/vibes-publish ci\b/.test(text)) return [];
  const out: Finding[] = [];
  if (mintsAppToken(raw))
    out.push(
      warn(
        "app-token",
        `release.yml mints the release GitHub App's token (${APP_TOKEN_ACTION}), which only the version PR needed, and there is none any more. Drop the step and its \`token\`/\`GH_TOKEN\` uses: \`GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}\` with job \`permissions: contents: write, packages: write\`. The RELEASE_APP_ID variable and RELEASE_APP_KEY secret can go once no repo uses them (gh-repo skill).`,
        RELEASE_WORKFLOW,
      ),
    );
  else if (!/^\s+contents:\s*write\b/m.test(text))
    out.push(
      warn(
        "app-token",
        "release.yml runs `vibes-publish ci` with GITHUB_TOKEN but without `contents: write`, so the tag push and the GitHub Releases fail. Give it `permissions: contents: write, packages: write`.",
        RELEASE_WORKFLOW,
      ),
    );
  return out;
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
  if (rootHasUvWorkspace(root) && !/\btest:py:changed\b|\btest-impacted run\b/.test(text))
    out.push(
      warn(
        "py-changed",
        "the repo has a uv workspace but ci.yml runs every Python test on a pull request. Run only the ones the change reaches, as the TypeScript side does: `yarn test:py:changed --base HEAD^1` on a PR (`uv run test-impacted run`, vibes-test-impacted pinned from vibes-repo), `yarn test:py` on a run by hand (toolchain skill, references/ci.md).",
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
