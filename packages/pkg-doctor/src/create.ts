import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { namePrefix } from "./names.ts";
import { registerPython } from "./register.ts";
import { sectionText, stringValue } from "./toml.ts";
import { findWorkspaceDirs, moduleName, readText } from "./workspaces.ts";

export type PackageKind = "py" | "ts";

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

/** One file the new workspace gets, relative to the repo root. */
export interface PlannedFile {
  path: string;
  text: string;
}

/** What `new` would do: the package name, its files, and whether it registers with uv. */
export interface WorkspacePlan {
  kind: PackageKind;
  dir: string;
  name: string;
  files: PlannedFile[];
  registersWithUv: boolean;
}

/** The kinds `new` can make, for `pkg-doctor new --list`. */
export const TEMPLATES: Record<PackageKind, string> = {
  ts: "node workspace: package.json (named like its siblings, exports ./src/index.ts), src/index.ts + one module, a vitest test, README, docs/",
  py: "uv member: pyproject.toml (the siblings' build backend, the root's requires-python), src/<module>/__init__.py, a pytest test, README, docs/; registered in the root pyproject",
};

/** Work out a new workspace on policy, named and built like its siblings, without writing it. */
export function planWorkspace(
  root: string,
  kind: PackageKind,
  dir: string,
  description: string,
): WorkspacePlan {
  if (existsSync(join(root, dir))) throw new Error(`${dir} already exists`);
  const leaf = basename(dir);
  const siblings = findWorkspaceDirs(root).filter((d) =>
    kind === "ts" ? d.hasPackageJson : d.hasPyproject,
  );
  const rootName =
    (JSON.parse(readText(root, "package.json") || "{}") as { name?: string }).name ?? "repo";
  const readme = `# ${leaf}\n\n${description}\n\nHow it works: [docs/](docs/${leaf}.md).\n`;
  const doc = `# ${leaf}\n\nWhat it does and how it is supposed to work, in the domain's words. One doc per\nfeature or module that needs words, mirroring src/ (test-doctor skill); the tests check it.\n`;
  const file = (path: string, text: string): PlannedFile => ({ path: `${dir}/${path}`, text });
  if (kind === "ts") {
    const name = `${namePrefix(siblings, `@${rootName.replace(/^@[^/]+\//, "")}/`)}${leaf}`;
    const pkg = {
      name,
      version: "0.0.0",
      private: true,
      description,
      type: "module",
      exports: { ".": "./src/index.ts" },
    };
    return {
      kind,
      dir,
      name,
      registersWithUv: false,
      files: [
        file("package.json", `${JSON.stringify(pkg, null, 2)}\n`),
        file("src/index.ts", `export { describe } from "./describe.ts";\n`),
        file(
          "src/describe.ts",
          `export function describe(): string {\n  return ${JSON.stringify(description)};\n}\n`,
        ),
        file(
          "tests/describe.test.ts",
          `import { expect, it } from "vite-plus/test";\nimport { describe } from "../src/index.ts";\n\nit("describes itself", () => {\n  expect(describe()).toBeTruthy();\n});\n`,
        ),
        file("README.md", readme),
        file(`docs/${leaf}.md`, doc),
      ],
    };
  }
  const name = `${namePrefix(siblings, "")}${leaf}`;
  const module = moduleName(name);
  const requires =
    stringValue(readText(root, "pyproject.toml"), "project", "requires-python") ?? ">=3.12";
  const pyproject = `[project]\nname = "${name}"\nversion = "0.0.0"\ndescription = "${description}"\nreadme = "README.md"\nrequires-python = "${requires}"\ndependencies = []\n\n${buildSystem(root, module)}`;
  return {
    kind,
    dir,
    name,
    registersWithUv: true,
    files: [
      file("pyproject.toml", pyproject),
      file(`src/${module}/__init__.py`, `"""${description}"""\n`),
      file(
        `tests/test_${module}.py`,
        `import ${module}\n\n\ndef test_imports():\n    assert ${module}.__doc__\n`,
      ),
      file("README.md", readme),
      file(`docs/${leaf}.md`, doc),
    ],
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
  return plan.name;
}
