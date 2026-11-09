import type { Finding } from "../finding.ts";
import { readText, type WorkspaceDir } from "@heygrady/repo-doctor";
import type { PackageJson } from "./node.ts";

const SPEC = "publish skill, references/contract.md";

/**
 * `publish` (warnings), for a repo whose `vibes.json` publishes to a registry: every TS
 * workspace outside `apps/` is a published library (no `"private": true`, a `publishConfig`, a
 * `build` script) and every app is `"private": true`, deployed rather than uploaded. Python
 * members are released by tag and are not checked. Only `apps/`, `packages/` and `tools/` are
 * workspaces, so a `templates/` folder is never looked at.
 */
export function checkPublish(
  root: string,
  w: WorkspaceDir,
  strategy: string | undefined,
): Finding[] {
  if (strategy !== "registry" || !w.hasPackageJson || w.hasPyproject) return [];
  const pkg = JSON.parse(readText(root, `${w.dir}/package.json`)) as PackageJson;
  const warn = (key: string, message: string): Finding => ({
    rule: "publish",
    severity: "warning",
    path: w.dir,
    key,
    message: `${message} (${SPEC}).`,
    fixable: false,
  });
  if (w.dir.startsWith("apps/"))
    return pkg.private === true
      ? []
      : [
          warn(
            "app-private",
            'an app is not a library: add "private": true (it is deployed, never uploaded)',
          ),
        ];
  const out: Finding[] = [];
  if (pkg.private === true)
    out.push(
      warn("private", 'a workspace outside apps/ is a published library: drop "private": true'),
    );
  if (pkg.publishConfig === undefined)
    out.push(
      warn(
        "publishConfig",
        "no publishConfig (GitHub Packages: access restricted, registry https://npm.pkg.github.com, built exports and bin)",
      ),
    );
  // A skills package ships its folders as they are: nothing to build.
  if (!pkg.scripts?.build && w.kind !== "skills")
    out.push(warn("build", 'no "build" script: a library is built to dist ("build": "vp pack")'));
  return out;
}
