import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { execFileSync } from "node:child_process";
import { PROJECTS } from "@heygrady/repo-doctor";
import { namePrefix } from "./names.ts";
import {
  findWorkspaceDirs,
  moduleName,
  readText,
  registerBin,
  registerPython,
  withKind,
  sectionText,
  stringValue,
} from "@heygrady/repo-doctor";
import { knownKinds } from "./kinds/brands.ts";
import { BASE_KINDS, type KindSpec, makeableKinds } from "./kinds/registry.ts";
import type { PlannedFile, TemplateContext } from "./templates/context.ts";
import { STORE_GIT } from "./templates/py-store.ts";

/** The kinds `new` can make, for `pkg-doctor new --list`: the registry's kinds with a template. */
export const TEMPLATES: Readonly<Record<string, string>> = makeableKinds(BASE_KINDS);

export type PackageKind = string;

/** A kind `new` can make. */
export function isPackageKind(kind: string): boolean {
  return Object.hasOwn(TEMPLATES, kind);
}

/** The kind recorded in the manifest it lives in, so the kind outlives `new` (`kind` rule). */
function stamp(files: PlannedFile[], dir: string, kind: string, spec: KindSpec): PlannedFile[] {
  const path = `${dir}/${spec.manifest}`;
  return files.map((f) =>
    f.path === path ? { ...f, text: withKind(spec.manifest, f.text, kind) } : f,
  );
}

function write(root: string, path: string, text: string): void {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** The newest published tag `<prefix>@x.y.z` of a project checkout; `fallback` when there is no
 * checkout or it has none. */
function latestTag(project: string, prefix: string, fallback: string): string {
  try {
    const out = execFileSync(
      "git",
      ["-C", join(PROJECTS, project), "tag", "--list", `${prefix}@*`, "--sort=-v:refname"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    return (
      out.split("\n").find((t) => new RegExp(`^${prefix}@\\d+\\.\\d+\\.\\d+$`).test(t)) ?? fallback
    );
  } catch {
    return fallback;
  }
}

/** The last known tags, when there is no checkout of the project that publishes them. */
export const RIG_CORE_FALLBACK_TAG = "rig-core@0.13.0";
export const STORE_FALLBACK_TAG = "store@0.4.0";

/** How a new store reaches vibes-store: a workspace member in vibes-repo itself, else a git tag. */
function vibesStoreSource(siblings: readonly { name?: string }[]): string {
  if (siblings.some((s) => s.name === "vibes-store")) return "{ workspace = true }";
  const tag = latestTag("vibes-repo", "store", STORE_FALLBACK_TAG);
  return `{ git = "${STORE_GIT}", tag = "${tag}", subdirectory = "packages/store" }`;
}

/** The build backend the repo's other Python members use, so a new one matches them. A model
 * package always gets the uv build backend (a hatchling sibling is not copied into it). */
function buildSystem(root: string, module: string, kind: PackageKind): string {
  const sibling = findWorkspaceDirs(root).find((d) => d.hasPyproject && !d.hasPackageJson);
  const toml = sibling ? readText(root, `${sibling.dir}/pyproject.toml`) : "";
  const build = sectionText(toml, "build-system").trim();
  if (!build || (kind === "py-model-package" && !build.includes("uv_build")))
    return '[build-system]\nrequires = ["uv_build>=0.9,<1"]\nbuild-backend = "uv_build"\n';
  const hatch = sectionText(toml, "tool.hatch.build.targets.wheel").trim()
    ? `\n[tool.hatch.build.targets.wheel]\npackages = ["src/${module}"]\n`
    : "";
  return `[build-system]\n${build}\n${hatch}`;
}

/** What `new` would do: the package name, its files, and whether it registers with uv. */
export interface WorkspacePlan {
  kind: PackageKind;
  dir: string;
  name: string;
  files: PlannedFile[];
  registersWithUv: boolean;
  /** A node CLI tool: the root gets it as a `workspace:*` devDependency, for `yarn <bin>`. */
  registersBin: boolean;
  /** What `new` prints after writing, for the owner to do by hand (a kind's next steps). */
  notes: string[];
}

/** Work out a new workspace on policy, named and built like its siblings, without writing it. */
export function planWorkspace(
  root: string,
  kind: PackageKind,
  dir: string,
  description: string,
): WorkspacePlan {
  const spec = knownKinds(root)[kind];
  const make = spec?.make;
  if (!spec || !make) throw new Error(`no template for kind "${kind}" (pkg-doctor new --list)`);
  if (existsSync(join(root, dir))) throw new Error(`${dir} already exists`);
  const python = spec.manifest === "pyproject.toml";
  const leaf = basename(dir);
  const siblings = findWorkspaceDirs(root).filter((d) =>
    python ? d.hasPyproject : d.hasPackageJson,
  );
  const rootName =
    (JSON.parse(readText(root, "package.json") || "{}") as { name?: string }).name ?? "repo";
  const name = python
    ? `${namePrefix(siblings, "")}${leaf}`
    : `${namePrefix(siblings, `@${rootName.replace(/^@[^/]+\//, "")}/`)}${leaf}`;
  const module = moduleName(name);
  const repositoryUrl = (
    JSON.parse(readText(root, "package.json") || "{}") as { repository?: { url?: string } }
  ).repository?.url;
  const ctx: TemplateContext = {
    dir,
    leaf,
    name,
    module,
    description,
    repositoryUrl,
    buildSystem: python ? buildSystem(root, module, kind) : "",
    requiresPython:
      stringValue(readText(root, "pyproject.toml"), "project", "requires-python") ?? ">=3.12",
    rigCoreTag:
      kind === "py-model-package"
        ? latestTag("vibes-model", "rig-core", RIG_CORE_FALLBACK_TAG)
        : undefined,
    vibesStoreSource: kind === "py-store" ? vibesStoreSource(siblings) : undefined,
  };
  const files = stamp(make(ctx), dir, kind, spec);
  const manifest = files.find((f) => f.path === `${dir}/package.json`)?.text;
  return {
    kind,
    dir,
    name,
    registersWithUv: python,
    registersBin: manifest !== undefined && "bin" in (JSON.parse(manifest) as object),
    files,
    notes: spec.after?.(ctx) ?? [],
  };
}

/** Create a workspace that is on policy from the start, registered and named like its siblings. */
export function createWorkspace(
  root: string,
  kind: PackageKind,
  dir: string,
  description: string,
): string {
  const plan = planWorkspace(root, kind, dir, description);
  for (const f of plan.files) write(root, f.path, f.text);
  if (plan.registersWithUv) registerPython(root, dir, plan.name);
  if (plan.registersBin) registerBin(root, plan.name);
  return plan.name;
}
