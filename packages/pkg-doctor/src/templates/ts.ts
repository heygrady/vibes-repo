import {
  DOC_NOTE,
  fileIn,
  libraryFields,
  packConfig,
  type PlannedFile,
  readme,
  type TemplateContext,
} from "./context.ts";

/** A TS library: `exports` at `./src/index.ts`, one module, a vitest test; published, built with `vp pack`. */
export function tsLibrary(ctx: TemplateContext): PlannedFile[] {
  const lib = libraryFields(ctx, false);
  const pkg = {
    name: ctx.name,
    version: "0.0.0",
    description: ctx.description,
    ...(lib.repository ? { repository: lib.repository } : {}),
    type: "module",
    files: lib.files,
    exports: { ".": "./src/index.ts" },
    publishConfig: lib.publishConfig,
    scripts: lib.scripts,
  };
  return [
    fileIn(ctx, "package.json", `${JSON.stringify(pkg, null, 2)}\n`),
    fileIn(ctx, "vite.config.ts", packConfig(false)),
    fileIn(ctx, "src/index.ts", `export { describe } from "./describe.ts";\n`),
    fileIn(
      ctx,
      "src/describe.ts",
      `export function describe(): string {\n  return ${JSON.stringify(ctx.description)};\n}\n`,
    ),
    fileIn(
      ctx,
      "tests/describe.test.ts",
      `import { expect, it } from "vite-plus/test";\nimport { describe } from "../src/index.ts";\n\nit("describes itself", () => {\n  expect(describe()).toBeTruthy();\n});\n`,
    ),
    fileIn(
      ctx,
      "README.md",
      readme(ctx, `${ctx.leaf}.md`, ["`describe()`: what the package owns, in a sentence"]),
    ),
    fileIn(ctx, `docs/${ctx.leaf}.md`, `# ${ctx.leaf}\n\n${DOC_NOTE}`),
  ];
}
