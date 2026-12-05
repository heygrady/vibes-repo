/** One file the new workspace gets, relative to the repo root. */
export interface PlannedFile {
  path: string;
  text: string;
}

/** What every template needs to know about the workspace it is making. */
export interface TemplateContext {
  /** Repo-relative folder, e.g. `tools/report`. */
  readonly dir: string;
  /** The folder name, e.g. `report`: also the bin name of a CLI. */
  readonly leaf: string;
  /** Package or distribution name, named like the siblings. */
  readonly name: string;
  /** Python import name (`block_store`); unused by TS templates. */
  readonly module: string;
  readonly description: string;
  /** The `[build-system]` (and hatch) text the siblings use; Python only. */
  readonly buildSystem: string;
  /** The root manifest's `repository.url`, so a library's package names its repo; TS only. */
  readonly repositoryUrl?: string;
  /** The root's `requires-python`; Python only. */
  readonly requiresPython: string;
  /** The rig-core release tag to pin (`rig-core@0.13.0`); model packages only. */
  readonly rigCoreTag?: string;
  /** The `[tool.uv.sources]` value for vibes-store (a workspace member or a git tag pin); stores only. */
  readonly vibesStoreSource?: string;
}

export function fileIn(ctx: TemplateContext, path: string, text: string): PlannedFile {
  return { path: `${ctx.dir}/${path}`, text };
}

/**
 * The README: what it owns, the usage block (`extra`), then "What's here", one line per export or
 * command other code may use, so an agent checks there before reimplementing one.
 */
export function readme(
  ctx: TemplateContext,
  doc: string,
  here: readonly string[],
  extra = "",
): string {
  const list = here.map((line) => `- ${line}\n`).join("");
  return `# ${ctx.leaf}\n\n${ctx.description}\n\n${extra}## What's here\n\n${list}\nHow it works: [docs/](docs/${doc}).\n`;
}

export const DOC_NOTE =
  "What it does and how it is supposed to work, in the domain's words. One doc per\nfeature or module that needs words, mirroring src/ (test-doctor skill); the tests check it.\n";

export function pyproject(ctx: TemplateContext, dependencies: string[], scripts = ""): string {
  const deps = dependencies.length > 0 ? `[${dependencies.map((d) => `"${d}"`).join(", ")}]` : "[]";
  return `[project]\nname = "${ctx.name}"\nversion = "0.0.0"\ndescription = "${ctx.description}"\nreadme = "README.md"\nrequires-python = "${ctx.requiresPython}"\ndependencies = ${deps}\n${scripts}\n${ctx.buildSystem}`;
}

/** The registry a TS library publishes to (publish skill, references/contract.md). */
export const REGISTRY = "https://npm.pkg.github.com";

/** The `package.json` fields that make a TS workspace a published library, in key order. */
export function libraryFields(
  ctx: TemplateContext,
  bin: boolean,
): { repository?: object; files: string[]; publishConfig: object; scripts: object } {
  return {
    ...(ctx.repositoryUrl
      ? { repository: { type: "git", url: ctx.repositoryUrl, directory: ctx.dir } }
      : {}),
    files: ["dist", "src"],
    publishConfig: {
      ...(bin ? { bin: { [ctx.leaf]: "./dist/cli.js" } } : {}),
      exports: { ".": { types: "./dist/index.d.ts", default: "./dist/index.js" } },
      access: "restricted",
      registry: REGISTRY,
    },
    scripts: { build: "vp pack" },
  };
}

/** `vite.config.ts` for a library: built only to publish, the source runs in the workspace. */
export function packConfig(bin: boolean): string {
  const entry = bin ? '["src/index.ts", "src/cli.ts"]' : '["src/index.ts"]';
  return `import { defineConfig } from "vite-plus";\n\n// Built only to publish (GitHub Packages); in the workspace the source runs.\nexport default defineConfig({\n  pack: {\n    entry: ${entry},\n    platform: "node",\n    format: ["esm"],\n    fixedExtension: false,\n    dts: true,\n  },\n});\n`;
}
