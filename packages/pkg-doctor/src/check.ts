import { checkDependencies } from "./deps/index.ts";
import type { Finding } from "./finding.ts";
import { knownKinds } from "./kinds/registry.ts";
import {
  checkDeno,
  checkKind,
  checkNode,
  checkPublish,
  checkPython,
  checkSkills,
} from "./rules/index.ts";
import { readVibesConfig } from "@heygrady/vibes-config";
import { checkRepo, findWorkspaceDirs, type RepoCheckOptions } from "@heygrady/repo-doctor";

/**
 * Every finding for the repo at `root`, optionally narrowed to some workspace folders: the repo
 * layer's (repo-doctor's `checkRepo`), then the package layer's, workspace by workspace.
 */
export function checkWorkspaces(
  root: string,
  only: readonly string[] = [],
  options: RepoCheckOptions = {},
): Finding[] {
  const dirs = findWorkspaceDirs(root);
  const vibes = readVibesConfig(root);
  const strategy = vibes.ok ? vibes.config.publish.strategy : undefined;
  const kinds = knownKinds(root);
  const findings = [
    // The root-level lock check only when the whole repo or the root is asked for.
    ...checkRepo(root, {
      ...options,
      dirs,
      locks: options.locks ?? (only.length === 0 || only.some((p) => p === ".")),
    }),
    ...dirs.flatMap((w) => [
      ...checkPython(root, w),
      // A skills package is content: its own rule instead of the TS ones.
      ...(w.kind === "skills" ? checkSkills(root, w) : checkNode(root, w)),
      ...checkDeno(root, w),
      ...checkPublish(root, w, strategy),
      ...checkKind(root, w, kinds),
    ]),
    ...checkDependencies(root, dirs),
  ];
  const wanted = only.map((p) => p.replace(/\/+$/, ""));
  return wanted.length === 0 ? findings : findings.filter((f) => wanted.includes(f.path));
}
