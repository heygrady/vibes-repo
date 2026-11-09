import { checkDependencies, type DependencyOptions } from "./deps/index.ts";
import type { Finding } from "./finding.ts";
import {
  checkDeno,
  checkFolderNames,
  checkHooks,
  checkLinks,
  checkManifests,
  checkNode,
  checkPublish,
  checkPython,
  checkRegistration,
  checkSkills,
  checkVibesConfig,
  checkYarnrc,
} from "./rules/index.ts";
import { readVibesConfig } from "@heygrady/vibes-config";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";

/** Every finding for the repo at `root`, optionally narrowed to some workspace folders. */
export function checkWorkspaces(
  root: string,
  only: readonly string[] = [],
  options: DependencyOptions = {},
): Finding[] {
  const dirs = findWorkspaceDirs(root);
  const internal = new Set(dirs.filter((d) => d.hasPackageJson && d.name).map((d) => d.name ?? ""));
  const vibes = readVibesConfig(root);
  const strategy = vibes.ok ? vibes.config.publish.strategy : undefined;
  const findings = [
    ...checkManifests(dirs),
    ...checkFolderNames(dirs),
    ...checkRegistration(root, dirs),
    ...dirs.flatMap((w) => [
      ...checkPython(root, w),
      // A skills package is content: its own rule instead of the TS ones.
      ...(w.kind === "skills" ? checkSkills(root, w) : checkNode(root, w, internal)),
      ...checkDeno(root, w),
      ...checkPublish(root, w, strategy),
    ]),
    ...checkLinks(root),
    ...checkVibesConfig(root),
    ...checkHooks(root),
    ...checkYarnrc(root),
    // The root-level ones (level, locks) only when the whole repo or the root is asked for.
    ...checkDependencies(root, dirs, {
      ...options,
      locks: options.locks ?? (only.length === 0 || only.some((p) => p === ".")),
    }),
  ];
  const wanted = only.map((p) => p.replace(/\/+$/, ""));
  return wanted.length === 0 ? findings : findings.filter((f) => wanted.includes(f.path));
}
