import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import type { Finding } from "../finding.ts";
import { APP_TOKEN_ACTION, mintsAppToken, stripComments } from "../gh/checks.ts";
import { field, manifests, uvSources } from "../links/find.ts";
import { findWorkspaceDirs, readText } from "../workspaces.ts";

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

const PY_TEST = /(?:^|\/)(?:test_[^/]*|[^/]*_test)\.py$/;

/**
 * A uv workspace at the root with Python tests in a member's `tests/`: what `test-impacted` can
 * cut to what a PR reaches. A uv workspace with no tests yet (vibes-package) has nothing to narrow.
 */
function rootHasPythonTests(root: string): boolean {
  const path = join(root, "pyproject.toml");
  if (!existsSync(path) || !/^\[tool\.uv\.workspace\]/m.test(readFileSync(path, "utf8")))
    return false;
  return findWorkspaceDirs(root)
    .filter((d) => d.hasPyproject && existsSync(join(root, d.dir, "tests")))
    .some((d) =>
      readdirSync(join(root, d.dir, "tests"), { recursive: true, encoding: "utf8" }).some((f) =>
        PY_TEST.test(f),
      ),
    );
}

/** The GitHub repos (`owner/repo`) the uv git sources fetch over https, from every pyproject. */
function githubGitSources(root: string): string[] {
  const repos = new Set<string>();
  for (const manifest of manifests(root).python)
    for (const table of uvSources(readText(root, manifest)).values()) {
      const m = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(
        field(table, "git") ?? "",
      );
      if (m?.[1]) repos.add(m[1]);
    }
  return [...repos].sort();
}

/**
 * What a CPU runner does not need from `uv.lock`: the CUDA stack (`nvidia-*` wheels beside a
 * locked torch, about 2.4 GB) and the reviewer agents' CLI (`openai-codex-cli-bin`, in
 * `rig-core[agents]`). Key `uv-install`.
 */
function ciUnneededWheels(root: string): string[] {
  const path = join(root, "uv.lock");
  if (!existsSync(path)) return [];
  const lock = readFileSync(path, "utf8");
  const found: string[] = [];
  if (/^name = "nvidia-/m.test(lock)) found.push("the CUDA build of torch (nvidia-* wheels)");
  if (/^name = "openai-codex-cli-bin"$/m.test(lock))
    found.push("the agents' CLIs (rig-core[agents])");
  return found;
}

/** The install caches a workflow saves: Yarn's (`setup-node` `cache: yarn`) and uv's (`setup-uv` `enable-cache: true`). */
function installCaches(text: string): Set<string> {
  const caches = new Set<string>();
  if (/cache:\s*yarn\b/.test(text)) caches.add("yarn");
  if (/enable-cache:\s*true\b/.test(text)) caches.add("uv");
  return caches;
}

/**
 * Every install cache `ci.yml` uses is saved by a workflow that runs on a push to main and
 * installs. A release.yml that installs Yarn but turns uv's cache off warms Yarn only.
 */
function warmsOnMain(root: string, needed: Set<string>): boolean {
  const dir = join(root, ".github/workflows");
  if (!existsSync(dir)) return false;
  const warmed = new Set<string>();
  for (const f of readdirSync(dir)) {
    if (!/\.ya?ml$/.test(f) || `.github/workflows/${f}` === CI_WORKFLOW) continue;
    const text = stripComments(readFileSync(join(dir, f), "utf8"));
    if (!/^\s+push:/m.test(triggers(text))) continue;
    const caches = installCaches(text);
    if (caches.has("yarn") && /yarn install/.test(text)) warmed.add("yarn");
    if (caches.has("uv") && /uv sync|uv-sync-ci\.sh/.test(text)) warmed.add("uv");
  }
  return [...needed].every((c) => warmed.has(c));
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
 * (key `pr-only`), and has a `timeout-minutes` (key `timeout`). A repo with a uv workspace and
 * Python tests in a member's `tests/` runs only the ones a PR reaches (`test:py:changed`, key `py-changed`). It runs the build when the root
 * `package.json` has a `build` script (a TS package added later would otherwise go unbuilt in
 * CI), and, when `vibes.json` says the repo versions (`publish.strategy` is not `none`), it
 * prints the pending versions into the job summary (`yarn vibes-publish status --markdown >>
 * "$GITHUB_STEP_SUMMARY"`) on a full clone (`fetch-depth: 0`: a shallow one has no tags).
 * A uv git source on GitHub over https needs a token for git in the job (key `git-token`: the
 * `insteadOf` step), since every repo on the standard is private. A repo without a `ci.yml` is
 * not this rule's business. A lock with the CUDA stack or the agents' CLIs installs through
 * `uv-sync-ci.sh` (key `uv-install`). A PR-only ci.yml that caches its installs has a workflow that
 * warms those caches on main (key `cache-warm`). A `release.yml` that runs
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
  const config = vibesConfigOrUndefined(root);
  const ciMode = config?.publish.ciMode ?? "pr-version";
  const hasChangelogPath = /^\s+paths:[^\n]*CHANGELOG\.md/m.test(triggers(text));
  if (ciMode === "pr-version" && !hasChangelogPath)
    out.push(
      warn(
        "release-paths",
        'release.yml runs on every push to main, but in pr-version mode only a merge that versioned has anything to release (one release run per ceremony). Give its push trigger `paths: ["**/CHANGELOG.md"]` (or set `publish.ciMode: "auto"`).',
        RELEASE_WORKFLOW,
      ),
    );
  if (ciMode === "auto" && hasChangelogPath)
    out.push(
      warn(
        "release-paths",
        'publish.ciMode is "auto", but release.yml filters push on `CHANGELOG.md`, so merges with conventional commits will not trigger versioning. Remove the `paths:` filter from release.yml.',
        RELEASE_WORKFLOW,
      ),
    );
  if (ciMode === "manual" && !/^\s+workflow_dispatch:/m.test(triggers(text)))
    out.push(
      warn(
        "release-dispatch",
        'publish.ciMode is "manual", but release.yml has no `workflow_dispatch:` trigger.',
        RELEASE_WORKFLOW,
      ),
    );
  if (config?.publish.provenance === true && !/^\s+id-token:\s*write\b/m.test(text))
    out.push(
      warn(
        "provenance-token",
        "publish.provenance is true, but release.yml lacks `id-token: write` permission for npmjs.com OIDC Trusted Publishing.",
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
        "ci.yml runs on a push: main takes changes only by a merged PR that passed this gate, so a run on main repeats it (a third of all CI minutes in a measured data workbench, 2026-12). Trigger on `pull_request` and `workflow_dispatch` only.",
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
  if (rootHasPythonTests(root) && !/\btest:py:changed\b|\btest-impacted run\b/.test(text))
    out.push(
      warn(
        "py-changed",
        "the repo has Python tests but ci.yml runs every one of them on a pull request. Run only the ones the change reaches, as the TypeScript side does: `yarn test:py:changed --base HEAD^1` on a PR (`uv run test-impacted run`, vibes-test-impacted pinned from vibes-repo), `yarn test:py` on a run by hand (toolchain skill, references/ci.md).",
      ),
    );
  const hosts = githubGitSources(root);
  if (hosts.length > 0 && /\buv sync\b/.test(text) && !/\.insteadOf\b/.test(text))
    out.push(
      warn(
        "git-token",
        `uv fetches ${hosts.join(", ")} by git over https, but ci.yml gives git no token: \`uv sync\` fails on a private repo. Before the install, add a step \`run: git config --global url."https://x-access-token:\${VIBES_REPO_GIT_TOKEN}@github.com/heygrady/".insteadOf "https://github.com/heygrady/"\` with \`env: VIBES_REPO_GIT_TOKEN: \${{ secrets.VIBES_REPO_GIT_TOKEN }}\`, a fine-grained token with Contents: read on every host repo (gh-repo skill; \`yarn repo-doctor gh secrets\` sets it).`,
      ),
    );
  const caches = installCaches(text);
  if (!/^\s+push:/m.test(triggers(text)) && caches.size > 0 && !warmsOnMain(root, caches))
    out.push(
      warn(
        "cache-warm",
        "ci.yml runs on pull requests only and caches its installs, but nothing saves those caches on main, so every new PR starts cold (a PR's caches are visible to that PR and to main, never to another PR). Add the template's .github/workflows/cache-warm.yml (installs only, on a push to main, with ci.yml's cache steps) and give ci.yml's setup-uv `save-cache: false` (toolchain skill, references/ci.md, Caching).",
      ),
    );
  const heavy = ciUnneededWheels(root);
  if (heavy.length > 0 && !/uv-sync-ci\.sh\b/.test(text))
    out.push(
      warn(
        "uv-install",
        `uv.lock holds ${heavy.join(" and ")}, which a CPU runner never uses, and ci.yml installs them all. Install with the template's \`.github/scripts/uv-sync-ci.sh\` (the CPU wheel of the locked torch, no \`agents\` group) and set \`UV_NO_SYNC: "1"\` (toolchain skill, references/ci.md, "What CI installs").`,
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
