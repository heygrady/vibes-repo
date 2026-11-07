import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Violation } from "../violation.ts";

/**
 * The checkout code-rules runs from (vibes-repo). Links into it are the standing links to the
 * standard's own tools (`docs/adopting.md`, Link the packages), not working links.
 */
export const STANDARD_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

/** `portal:`, `link:` and `file:` specifiers: the ones that name a folder on this machine. */
const LOCAL = /^(portal|link|file):(.+)$/;

/** The dependency fields of a `package.json` that can hold a local specifier. */
const FIELDS = ["resolutions", "dependencies", "devDependencies", "optionalDependencies"] as const;

/** `name = { path = "..." ... }` entries of a `[tool.uv.sources]` table. */
function uvPathSources(toml: string): [string, string][] {
  const table = /^\[tool\.uv\.sources\]\s*$([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(toml)?.[1] ?? "";
  return [...table.matchAll(/^\s*"?([A-Za-z0-9._-]+)"?\s*=\s*\{[^}]*\bpath\s*=\s*"([^"]+)"/gm)].map(
    (m) => [m[1] ?? "", m[2] ?? ""],
  );
}

function outside(root: string, from: string, target: string, standard: string): boolean {
  const abs = isAbsolute(target) ? target : resolve(join(root, from), target);
  const inRepo = !relative(resolve(root), abs).startsWith("..");
  const inStandard = !relative(standard, abs).startsWith("..");
  return !inRepo && !inStandard;
}

function finding(path: string, name: string, target: string, python: boolean): Violation {
  const undo = python
    ? "restore the git source pinned to its tag, then `uv lock`"
    : `\`yarn unlink ${name}\` once it is on GitHub Packages`;
  return {
    rule: "cross-repo-link",
    severity: "warning",
    path,
    key: `link ${name}`,
    message: `\`${name}\` is linked to ${target}, outside this repo. Fine on a hot branch while developing; the portable form is the published package (${undo}). In a repo that collaborates or runs GitHub workflows, a link lives on a branch, not main (cross-repo skill).`,
  };
}

/**
 * `cross-repo-link` (a warning, never failing): a dependency resolved from a folder outside the
 * repo (a `yarn link` `portal:`, a `link:` or `file:` specifier, a uv `path` source). Links are
 * fine while developing; listing them keeps the plan to publish and unlink visible. Links into
 * the standard's own checkout (the vibes-repo tools) are not listed.
 */
export function checkCrossRepoLinks(
  root: string,
  manifests: readonly string[],
  standard: string = STANDARD_ROOT,
): Violation[] {
  const out: Violation[] = [];
  for (const path of manifests) {
    if (!existsSync(join(root, path))) continue;
    const text = readFileSync(join(root, path), "utf8");
    const from = dirname(path);
    if (path.endsWith("package.json")) {
      let pkg: Record<string, unknown>;
      try {
        pkg = JSON.parse(text) as Record<string, unknown>;
      } catch {
        continue;
      }
      const seen = new Set<string>();
      for (const field of FIELDS) {
        const deps = (pkg[field] ?? {}) as Record<string, unknown>;
        for (const [name, spec] of Object.entries(deps)) {
          const target = typeof spec === "string" ? LOCAL.exec(spec)?.[2] : undefined;
          if (!target || seen.has(name) || !outside(root, from, target, standard)) continue;
          seen.add(name);
          out.push(finding(path, name, target, false));
        }
      }
    } else {
      for (const [name, target] of uvPathSources(text))
        if (outside(root, from, target, standard)) out.push(finding(path, name, target, true));
    }
  }
  return out;
}
