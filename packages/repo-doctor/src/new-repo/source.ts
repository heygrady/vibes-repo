import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** The repo template vibes-repo owns, on GitHub (private: needs `gh auth setup-git`). */
export const DEFAULT_TEMPLATE = "heygrady/vibes-repo-example";

/** A template ready to read: a local checkout, and how to let go of it. */
export interface TemplateSource {
  readonly dir: string;
  /** What the user named: a path, a URL or `owner/repo`. */
  readonly spec: string;
  readonly release: () => void;
}

const GITHUB_SHORT = /^[\w.-]+\/[\w.-]+$/;
const URL_LIKE = /^(?:[a-z+]+:\/\/|git@)/;

/**
 * Where to clone `spec` from, or undefined for a local path: a URL as given, `owner/repo` as
 * GitHub over HTTPS (the credential helper `gh auth setup-git` installs answers for a private one).
 */
export function cloneUrl(spec: string, cwd: string): string | undefined {
  if (URL_LIKE.test(spec)) return spec;
  if (existsSync(resolve(cwd, spec))) return undefined;
  if (GITHUB_SHORT.test(spec)) return `https://github.com/${spec.replace(/\.git$/, "")}.git`;
  return undefined;
}

/**
 * The template as a local checkout: a local path is used as it is (only read); a URL or
 * `owner/repo` is cloned shallow into a temp folder that `release` removes.
 */
export function openTemplate(spec: string, cwd: string): TemplateSource {
  const url = cloneUrl(spec, cwd);
  if (!url) return { dir: resolve(cwd, spec), spec, release: () => {} };
  const scratch = mkdtempSync(join(tmpdir(), "new-repo-template-"));
  const release = () => rmSync(scratch, { recursive: true, force: true });
  const dir = join(scratch, "template");
  const done = spawnSync("git", ["clone", "-q", "--depth", "1", url, dir], { encoding: "utf8" });
  if (done.status !== 0) {
    release();
    throw new Error(
      `could not clone the template ${url}: ${done.stderr.trim() || "git clone failed"}` +
        " (a private GitHub repo needs access and `gh auth setup-git`; or pass --template <local checkout>)",
    );
  }
  return { dir, spec, release };
}
