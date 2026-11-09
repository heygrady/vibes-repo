import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Finding } from "../finding.ts";
import type { WorkspaceDir } from "../workspaces.ts";

const PKG = "@heygrady/pkg-doctor";
const REPO = "@heygrady/repo-doctor";

interface RootManifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  resolutions?: Record<string, string>;
}

/** How to add repo-doctor so it matches pkg-doctor: a range, or a standing `portal:` link. */
type Plan =
  | { readonly how: "range"; readonly field: Field; readonly spec?: string }
  | { readonly how: "portal"; readonly field: Field; readonly dir?: string };

type Field = "dependencies" | "devDependencies";

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

/** The repo-doctor checkout beside a linked pkg-doctor (`<checkout>/packages/repo-doctor`). */
function linkedRepoDoctor(root: string, pkg: RootManifest, pkgDir: string): string | undefined {
  const own = /^portal:(.+)$/.exec(pkg.resolutions?.[REPO] ?? "")?.[1];
  const dir = own ? resolve(root, own) : join(dirname(resolve(root, pkgDir)), "repo-doctor");
  const name = readJson<{ name?: string }>(join(dir, "package.json"))?.name;
  return name === REPO ? dir : undefined;
}

/**
 * The repo-doctor range that matches pkg-doctor's: the version the installed pkg-doctor
 * depends on (its published manifest names it), with the prefix pkg-doctor is declared with.
 */
function matchingRange(root: string, pkgSpec: string): string | undefined {
  const prefix = /^([\^~]?)\d/.exec(pkgSpec)?.[1];
  const installed = readJson<RootManifest>(join(root, "node_modules", PKG, "package.json"));
  const version = /^[\^~]?(\d+\.\d+\.\d+\S*)$/.exec(installed?.dependencies?.[REPO] ?? "")?.[1];
  return prefix === undefined || !version ? undefined : `${prefix}${version}`;
}

/**
 * What is missing, when the root uses pkg-doctor but does not declare repo-doctor directly
 * (Yarn exposes only direct dependencies' bins, so `yarn repo-doctor` would not run). The
 * repo that hosts repo-doctor (vibes-repo) is exempt.
 */
function plan(root: string, dirs: readonly WorkspaceDir[]): Plan | undefined {
  if (dirs.some((d) => d.name === REPO)) return undefined;
  const pkg = readJson<RootManifest>(join(root, "package.json"));
  if (!pkg) return undefined;
  if (pkg.dependencies?.[REPO] !== undefined || pkg.devDependencies?.[REPO] !== undefined)
    return undefined;
  const field: Field = pkg.dependencies?.[PKG] !== undefined ? "dependencies" : "devDependencies";
  const portal = /^portal:(.+)$/.exec(pkg.resolutions?.[PKG] ?? "")?.[1];
  if (portal) return { how: "portal", field, dir: linkedRepoDoctor(root, pkg, portal) };
  const spec = pkg[field]?.[PKG];
  if (spec === undefined) return undefined;
  return { how: "range", field, spec: matchingRange(root, spec) };
}

/**
 * `repo-doctor-missing`, a warning: the repo runs pkg-doctor without repo-doctor as a direct
 * dependency of its root, so the moved commands (`gh`, `link`, `pin`, `links`, `storage`...)
 * run only through pkg-doctor's aliases, which go in a later release. Fixable when the fix is
 * known and matches pkg-doctor's own declaration: the range the installed pkg-doctor depends on,
 * or, for a linked pkg-doctor, the repo-doctor checkout beside it.
 */
export function checkRepoDoctorDep(root: string, dirs: readonly WorkspaceDir[]): Finding[] {
  const p = plan(root, dirs);
  if (!p) return [];
  const why = `${PKG} is a root dependency but ${REPO} is not: the moved commands run as \`yarn repo-doctor <command>\` only from a direct dependency, and pkg-doctor's aliases for them go in a later release.`;
  let fix: string;
  if (p.how === "range")
    fix = p.spec
      ? `Add "${REPO}": "${p.spec}" to ${p.field} (the version pkg-doctor depends on), then \`yarn\`.`
      : `Add ${REPO} to ${p.field} at the version the installed pkg-doctor depends on (node_modules/${PKG}/package.json), then \`yarn\`.`;
  else
    fix = `pkg-doctor is linked: \`repo-doctor link ${p.dir ?? "<checkout>/packages/repo-doctor"}\` (as \`yarn pkg-doctor link\` until it is installed) links it beside it.`;
  const fixable = p.how === "range" ? p.spec !== undefined : p.dir !== undefined;
  return [
    {
      rule: "repo-doctor-missing",
      severity: "warning",
      path: ".",
      key: "repo-doctor",
      fixable,
      message: `${why} ${fix}`,
    },
  ];
}

/**
 * Add repo-doctor to the root the way pkg-doctor is declared: the matching range, or a `"*"`
 * declaration and a `portal:` resolution to the checkout beside the linked pkg-doctor (what
 * `repo-doctor link` writes). Leaves the repo as it is when the fix is not known; `yarn` installs.
 */
export function fixRepoDoctorDep(root: string, dirs: readonly WorkspaceDir[]): void {
  const p = plan(root, dirs);
  const path = join(root, "package.json");
  if (!p || !existsSync(path)) return;
  const pkg = JSON.parse(readFileSync(path, "utf8")) as RootManifest & Record<string, unknown>;
  if (p.how === "range") {
    if (!p.spec) return;
    pkg[p.field] = { ...pkg[p.field], [REPO]: p.spec };
  } else {
    if (!p.dir) return;
    pkg[p.field] = { ...pkg[p.field], [REPO]: "*" };
    pkg.resolutions = { ...pkg.resolutions, [REPO]: pkg.resolutions?.[REPO] ?? `portal:${p.dir}` };
  }
  writeFileSync(path, `${JSON.stringify(pkg, null, 2)}\n`);
}
