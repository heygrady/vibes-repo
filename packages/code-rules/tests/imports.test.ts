import { describe, expect, it } from "vite-plus/test";
import { checkImports } from "../src/rules/index.ts";
import { file, pyWorkspace, workspace } from "./fixtures.ts";

const verticals = workspace("packages/verticals");
const dashboard = workspace("apps/dashboard", { dependsOn: [verticals.name] });
const db = pyWorkspace("packages/db");
const api = pyWorkspace("apps/api", { dependsOn: [db.name] });
const feeds = pyWorkspace("packages/feeds");
const all = [verticals, dashboard, db, api, feeds];

const messages = (f: ReturnType<typeof file>): string[] =>
  checkImports([f], all).map((v) => v.message);

describe("import-boundary (TS)", () => {
  it("allows declared packages by name and relative imports inside the workspace", () => {
    const text = `import { VERTICALS } from "@demo/verticals";\nimport x from "../lib/x.ts";\nimport "astro";\n`;
    expect(messages(file(dashboard, "src/pages/index.astro", text))).toEqual([]);
  });

  it("flags relative paths into another workspace, deep imports and undeclared packages", () => {
    const text = [
      `import { a } from "../../../packages/verticals/src/taxonomy.ts";`,
      `import { b } from "@demo/verticals/src/taxonomy.ts";`,
    ].join("\n");
    expect(messages(file(dashboard, "src/a.ts", text))).toEqual([
      expect.stringMatching(/reaches outside apps\/dashboard/),
      expect.stringMatching(/deep import/),
    ]);
    const undeclared = `import { c } from "@demo/dashboard";\n`;
    expect(messages(file(verticals, "src/a.ts", undeclared))).toEqual([
      expect.stringMatching(/without declaring it/),
    ]);
  });
});

describe("import-boundary (Python)", () => {
  it("allows a declared package's top level and its own submodules", () => {
    const own = `from demo_api.routes import x\n`;
    const declared = `from demo_db import connect\nimport os, demo_db\n`;
    expect(messages(file(api, "src/demo_api/main.py", own + declared))).toEqual([]);
  });

  it("flags deep and undeclared imports", () => {
    const text = `from demo_db.connection import connect\nimport demo_feeds\n`;
    expect(messages(file(api, "src/demo_api/main.py", text))).toEqual([
      expect.stringMatching(/"demo_db.connection" is a deep import/),
      expect.stringMatching(/demo-feeds without declaring/),
    ]);
  });
});

describe("import-boundary (look-alikes)", () => {
  it("ignores import statements inside strings and comments", () => {
    const text = [
      "// import { a } from '../../../packages/verticals/src/x.ts';",
      'const example = `import { b } from "@demo/verticals/src/x.ts";`;',
      "export const c = example;",
    ].join("\n");
    expect(messages(file(dashboard, "src/a.ts", text))).toEqual([]);
  });
});
