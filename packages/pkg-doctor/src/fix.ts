import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkWorkspaces } from "./check.ts";
import type { Finding } from "./finding.ts";
import { LAYERS, type RuleId } from "./layers.ts";
import { findWorkspaceDirs, fixRepo, readText, withKind } from "@heygrady/repo-doctor";
import { kindManifest } from "./kinds/infer.ts";
import { knownKinds } from "./kinds/registry.ts";
import { inferredKind } from "./rules/kind.ts";
import { moveStrayTests } from "./tests-layout.ts";
import type { PackageJson } from "./rules/index.ts";

const UV_RULES: readonly RuleId[] = ["uv-member", "uv-root-dependency", "uv-source"];

/**
 * Apply every fixable finding (but those `skip` says to leave, and, when `rules` names some, only
 * those rules; `select` narrows further, as the command does to what the check shows); return
 * what was fixed, plus any part a fix had to leave (not fixable). uv registration is one fix,
 * so naming any `uv-*` rule selects all three. The repo layer's fixes are repo-doctor's
 * (`fixRepo`); the package layer's are here.
 */
export function fixWorkspaces(
  root: string,
  only: readonly string[] = [],
  skip: (finding: Finding) => boolean = () => false,
  rules: readonly string[] = [],
  select: (finding: Finding) => boolean = () => true,
): Finding[] {
  const uvWanted = rules.some((r) => (UV_RULES as readonly string[]).includes(r));
  const wanted = (f: Finding): boolean =>
    rules.length === 0 || rules.includes(f.rule) || (uvWanted && UV_RULES.includes(f.rule));
  // uv registration is one fix (member, root dependency, source together): any part off stops it.
  const uvOff = (f: Finding): boolean =>
    f.rule.startsWith("uv-") && UV_RULES.some((rule) => skip({ ...f, rule }));
  const fixable = checkWorkspaces(root, only, { locks: false }).filter(
    (f) => f.fixable && wanted(f) && select(f) && !skip(f) && !uvOff(f),
  );
  fixRepo(
    root,
    fixable.filter((f) => LAYERS[f.rule] === "repo"),
  );
  const left: Finding[] = [];
  for (const f of fixable) {
    if (f.rule === "node-esm") fixEsm(root, f.path);
    else if (f.rule === "kind") fixKind(root, f.path);
    else if (f.rule === "tests-layout")
      for (const why of moveStrayTests(
        root,
        f.path,
        existsSync(join(root, f.path, "pyproject.toml")),
      ))
        left.push({ ...f, message: `left in place: ${why}`, fixable: false });
  }
  return [...fixable, ...left];
}

function fixEsm(root: string, dir: string): void {
  const path = `${dir}/package.json`;
  const pkg = JSON.parse(readText(root, path)) as PackageJson & Record<string, unknown>;
  pkg.type = "module";
  writeFileSync(join(root, path), `${JSON.stringify(pkg, null, 2)}\n`);
}

/** Record the kind the evidence names (`kind`'s fix: only offered when it names exactly one). */
function fixKind(root: string, dir: string): void {
  const w = findWorkspaceDirs(root).find((d) => d.dir === dir);
  const manifest = w && kindManifest(w);
  const kind = w && inferredKind(root, w, knownKinds(root));
  if (!manifest || !kind) return;
  const path = `${dir}/${manifest}`;
  writeFileSync(join(root, path), withKind(manifest, readText(root, path), kind));
}
