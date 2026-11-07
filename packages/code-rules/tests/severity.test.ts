import { describe, expect, it } from "vite-plus/test";
import {
  checkBucketNames,
  checkDependencies,
  checkEntryFiles,
  checkImports,
  checkOwnership,
  checkSingleModuleFolders,
} from "../src/rules/index.ts";
import { file, workspace } from "./fixtures.ts";

// Errors are reserved for findings that are always wrong; conventions only warn.
describe("severity", () => {
  const app = workspace("apps/web");
  const pkg = workspace("packages/a");

  it("warns on conventions", () => {
    const conventions = [
      ...checkEntryFiles([file(pkg, "src/shim.ts", `export { a } from "./a.ts";\n`)]),
      ...checkBucketNames([file(pkg, "src/utils.ts")]),
      ...checkSingleModuleFolders([file(pkg, "src/x/index.ts"), file(pkg, "src/x/y.ts")]),
      ...checkOwnership([pkg], "", "AGENTS.md"),
    ];
    expect(conventions.length).toBe(4);
    expect(new Set(conventions.map((v) => v.severity))).toEqual(new Set(["warning"]));
  });

  it("fails on broken boundaries", () => {
    const broken = [
      ...checkImports([file(app, "src/a.ts", `import "../../packages/a/src/x.ts";\n`)], [app, pkg]),
      ...checkDependencies([workspace("packages/b", { dependsOn: ["@demo/web"] }), app]),
    ];
    expect(broken.length).toBe(2);
    expect(new Set(broken.map((v) => v.severity))).toEqual(new Set(["error"]));
  });
});
