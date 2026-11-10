import { existsSync } from "node:fs";
import { join } from "node:path";
import { type BrandWorkspace, readText, type WorkspaceDir } from "@heygrady/repo-doctor";
import type { PackageBrand } from "../kinds/brands.ts";
import type { BrandRuleId, RuleId } from "../layers.ts";
import type { Finding } from "../finding.ts";

/** Every rule id the repo's brands add, as `<brand>/<rule>`: what an `off` entry may name. */
export function brandRuleIds(brands: readonly PackageBrand[]): BrandRuleId[] {
  return brands.flatMap((b) => (b.rules ?? []).map((r) => `${b.name}/${r.id}` as BrandRuleId));
}

function workspace(root: string, w: WorkspaceDir, kind: string): BrandWorkspace {
  return {
    root,
    dir: w.dir,
    kind,
    ...(w.name ? { name: w.name } : {}),
    read: (path) => readText(root, `${w.dir}/${path}`),
    has: (path) => existsSync(join(root, w.dir, path)),
  };
}

/**
 * The brands' rules keyed by kind: each runs on every workspace that records one of its kinds,
 * and reports under `<brand>/<rule>` (layer `brand`), never fixable. A rule that throws is an
 * error finding of that rule, so a broken brand shows instead of passing.
 */
export function checkBrandRules(
  root: string,
  dirs: readonly WorkspaceDir[],
  brands: readonly PackageBrand[],
): Finding[] {
  const out: Finding[] = [];
  for (const brand of brands)
    for (const rule of brand.rules ?? []) {
      const id: RuleId = `${brand.name}/${rule.id}`;
      for (const w of dirs) {
        if (w.kind === undefined || !rule.kinds.includes(w.kind)) continue;
        try {
          for (const f of rule.check(workspace(root, w, w.kind)))
            out.push({
              rule: id,
              severity: f.severity,
              path: w.dir,
              message: f.message,
              fixable: false,
              ...(f.key ? { key: f.key } : {}),
            });
        } catch (error) {
          out.push({
            rule: id,
            severity: "error",
            path: w.dir,
            message: `the rule threw: ${(error as Error).message}`,
            fixable: false,
            key: "threw",
          });
        }
      }
    }
  return out;
}
