import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkImports, checkPyExports } from "../src/rules/index.ts";
import { pyprojectExports } from "../src/workspaces.ts";
import { file, pyWorkspace, tempRepo, workspace } from "./fixtures.ts";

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

describe("python public modules ([tool.vibes] exports)", () => {
  const lib = pyWorkspace("packages/lib", { pyExports: ["names", "tables.*"] });
  const app = pyWorkspace("apps/app", { dependsOn: [lib.name] });
  const deep = (text: string) =>
    checkImports([file(app, "src/demo_app/main.py", text)], [lib, app]).map((v) => v.message);

  it("allows the package, its declared modules and everything under a declared subpackage", () => {
    expect(
      deep(
        "import demo_lib\nfrom demo_lib import thing\nfrom demo_lib.names import n\n" +
          "from demo_lib.tables import t\nfrom demo_lib.tables.values import v\n",
      ),
    ).toEqual([]);
  });

  it("flags an undeclared module, and a private one even under a declared subpackage", () => {
    expect(deep("from demo_lib.builder import b\nfrom demo_lib.tables._cache import c\n")).toEqual([
      expect.stringMatching(/"demo_lib.builder" is a deep import/),
      expect.stringMatching(/"demo_lib.tables._cache" is a deep import/),
    ]);
  });

  it("checks each declared module exists and is not private", () => {
    const root = tempRepo({
      "packages/lib/pyproject.toml":
        '[project]\nname = "demo-lib"\n\n[tool.vibes]\nexports = [\n  "names",  # people\n  "tables.*",\n  "gone",\n  "_private",\n]\n',
      "packages/lib/src/demo_lib/__init__.py": "",
      "packages/lib/src/demo_lib/names.py": "",
      "packages/lib/src/demo_lib/tables/__init__.py": "",
    });
    const ws = pyWorkspace("packages/lib", {
      pyExports: ["names", "tables.*", "gone", "_private"],
    });
    expect(checkPyExports(root, [ws]).map((v) => v.key)).toEqual([
      "export-missing gone",
      "export-private _private",
    ]);
    expect(
      pyprojectExports(readFileSync(join(root, "packages/lib/pyproject.toml"), "utf8")),
    ).toEqual(["names", "tables.*", "gone", "_private"]);
  });
});
