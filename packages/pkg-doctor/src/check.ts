import type { Finding } from "./finding.ts";
import {
  checkDeno,
  checkLinks,
  checkManifests,
  checkNode,
  checkPython,
  checkRegistration,
  checkVibesConfig,
} from "./rules/index.ts";
import { findWorkspaceDirs } from "./workspaces.ts";

/** Every finding for the repo at `root`, optionally narrowed to some workspace folders. */
export function checkWorkspaces(root: string, only: readonly string[] = []): Finding[] {
  const dirs = findWorkspaceDirs(root);
  const internal = new Set(dirs.filter((d) => d.hasPackageJson && d.name).map((d) => d.name ?? ""));
  const findings = [
    ...checkManifests(dirs),
    ...checkRegistration(root, dirs),
    ...dirs.flatMap((w) => [
      ...checkPython(root, w),
      ...checkNode(root, w, internal),
      ...checkDeno(root, w),
    ]),
    ...checkLinks(root),
    ...checkVibesConfig(root),
  ];
  const wanted = only.map((p) => p.replace(/\/+$/, ""));
  return wanted.length === 0 ? findings : findings.filter((f) => wanted.includes(f.path));
}
