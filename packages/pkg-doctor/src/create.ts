import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { PROJECTS } from "./links/drift.ts";
import { namePrefix } from "./names.ts";
import { registerBin, registerPython } from "./register.ts";
import type { PlannedFile, TemplateContext } from "./templates/context.ts";
import { pyCli } from "./templates/py-cli.ts";
import { pyModelPackage } from "./templates/py-model-package.ts";
import { pyLibrary } from "./templates/py.ts";
import { tsCli } from "./templates/ts-cli.ts";
import { tsLibrary } from "./templates/ts.ts";
import { sectionText, stringValue } from "./toml.ts";
import { findWorkspaceDirs, moduleName, readText } from "./workspaces.ts";

/** The kinds `new` can make, for `pkg-doctor new --list`. */
export const TEMPLATES = {
  ts: "node workspace: package.json (named like its siblings, exports ./src/index.ts), src/index.ts + one module, a vitest test, README, docs/",
  py: "uv member: pyproject.toml (the siblings' build backend, the root's requires-python), src/<module>/__init__.py, a pytest test, README, docs/; registered in the root pyproject",
  "ts-cli":
    "node CLI tool (gunshi): a bin at src/cli.ts with the route table, src/commands/hello.ts, a domain module, tests that drive main(argv), README, docs/run.md",
  "py-cli":
    "uv CLI tool (cyclopts): a [project.scripts] entry, src/<module>/cli.py with the routes, commands/hello.py, a domain module, tests that drive the app, README, docs/run.md; registered in the root pyproject",
  "py-model-package":
    "uv model package: a stable interface at src/<module>/__init__.py (contract types, layer reader, registry.current), features/ for the model's parts (contract, registry), tests mirroring src/, README, docs/ (parts table, contract, registry); depends on rig-core (vibes-model)",
} as const;

export type PackageKind = keyof typeof TEMPLATES;

export function isPackageKind(kind: string): kind is PackageKind {
  return Object.hasOwn(TEMPLATES, kind);
}

const MAKERS: Record<PackageKind, (ctx: TemplateContext) => PlannedFile[]> = {
  ts: tsLibrary,
  py: pyLibrary,
  "ts-cli": tsCli,
  "py-cli": pyCli,
  "py-model-package": pyModelPackage,
};

function write(root: string, path: string, text: string): void {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** The build backend the repo's other Python members use, so a new one matches them. */
function buildSystem(root: string, module: string): string {
  const sibling = findWorkspaceDirs(root).find((d) => d.hasPyproject && !d.hasPackageJson);
  const toml = sibling ? readText(root, `${sibling.dir}/pyproject.toml`) : "";
  const build = sectionText(toml, "build-system").trim();
  if (!build)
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
}

/** Work out a new workspace on policy, named and built like its siblings, without writing it. */
export function planWorkspace(
  root: string,
  kind: PackageKind,
  dir: string,
  description: string,
): WorkspacePlan {
  if (existsSync(join(root, dir))) throw new Error(`${dir} already exists`);
  const python = kind.startsWith("py");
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
    buildSystem: python ? buildSystem(root, module) : "",
    requiresPython:
      stringValue(readText(root, "pyproject.toml"), "project", "requires-python") ?? ">=3.12",
    rigCorePath: relative(
      resolve(root, dir),
      join(PROJECTS, "vibes-model", "packages", "rig-core"),
    ),
  };
  return {
    kind,
    dir,
    name,
    registersWithUv: python,
    registersBin: kind === "ts-cli",
    files: MAKERS[kind](ctx),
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
