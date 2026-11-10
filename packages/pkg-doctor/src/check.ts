import { checkDependencies } from "./deps/index.ts";
import type { Finding } from "./finding.ts";
import { mergeKinds, packageBrands } from "./kinds/brands.ts";
import { checkBrandRules } from "./rules/brand.ts";
import {
  checkBinEntry,
  checkDeno,
  checkKind,
  checkNode,
  checkPublish,
  checkPython,
  checkSkills,
} from "./rules/index.ts";
import { readVibesConfig } from "@heygrady/vibes-config";
import {
  checkRepo,
  declaredBrands,
  findWorkspaceDirs,
  type RepoCheckOptions,
} from "@heygrady/repo-doctor";

/**
 * Every finding for the repo at `root`, optionally narrowed to some workspace folders: the repo
 * layer's (repo-doctor's `checkRepo`), then the package layer's, workspace by workspace, then
 * the rules of the brands `vibes.json` declares (docs/brands.md).
 */
export function checkWorkspaces(
  root: string,
  only: readonly string[] = [],
  options: RepoCheckOptions = {},
): Finding[] {
  const dirs = findWorkspaceDirs(root);
  const vibes = readVibesConfig(root);
  const strategy = vibes.ok ? vibes.config.publish.strategy : undefined;
  const { brands, findings: brandKinds } = packageBrands(root);
  const kinds = mergeKinds(brands);
  const declared = declaredBrands(root);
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
      ...checkBinEntry(root, w),
      ...checkPublish(root, w, strategy),
      ...checkKind(root, w, kinds, declared),
    ]),
    ...brandKinds,
    ...checkBrandRules(root, dirs, brands),
    ...checkDependencies(root, dirs),
  ];
  const wanted = only.map((p) => p.replace(/\/+$/, ""));
  return wanted.length === 0 ? findings : findings.filter((f) => wanted.includes(f.path));
}
