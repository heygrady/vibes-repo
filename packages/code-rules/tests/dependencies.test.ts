import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkRepo, findWorkspaces, pyprojectDependencies } from "../src/index.ts";
import { checkDependencies, checkOwnership } from "../src/rules/index.ts";
import { workspace } from "./fixtures.ts";

const pkg = (dir: string, dependsOn: string[] = []) => workspace(dir, { dependsOn });

describe("dependency-direction", () => {
  it("allows apps and tools on packages, tools on tools", () => {
    const found = checkDependencies([
      pkg("packages/a"),
      pkg("apps/web", ["@demo/a"]),
      pkg("tools/x", ["@demo/a"]),
      pkg("tools/y", ["@demo/x"]),
    ]);
    expect(found).toEqual([]);
  });

  it("flags dependencies on apps, packages on tools, and cycles", () => {
    const found = checkDependencies([
      pkg("packages/a", ["@demo/web", "@demo/x"]),
      pkg("apps/web"),
      pkg("tools/x"),
      pkg("packages/b", ["@demo/c"]),
      pkg("packages/c", ["@demo/b"]),
    ]);
    expect(found.map((v) => v.message)).toEqual([
      "a package may not depend on the app @demo/web.",
      "a package may not depend on the tool @demo/x.",
      "dependency cycle: @demo/b -> @demo/c -> @demo/b.",
    ]);
  });
});

describe("workspaces", () => {
  it("reads project dependencies from pyproject.toml", () => {
    const toml = `[project]\nname = "x"\ndependencies = [\n  "fastapi>=0.162",\n  "demo-db",\n  "uvicorn[standard]>=0.54",\n]\n\n[dependency-groups]\ndev = ["pytest"]\n`;
    expect(pyprojectDependencies(toml)).toEqual(["fastapi", "demo-db", "uvicorn"]);
  });

  it("is not cut short by extras in brackets", () => {
    const toml = `[project]\ndependencies = [\n  "psycopg[binary]>=3.3",\n  "demo-db",\n]\n`;
    expect(pyprojectDependencies(toml)).toEqual(["psycopg", "demo-db"]);
  });

  it("finds every workspace in this repo, and each is in the ownership map", () => {
    const root = new URL("../../../", import.meta.url).pathname;
    const found = findWorkspaces(root);
    expect(found.map((w) => w.dir)).toContain("packages/code-rules");
    const map = "`packages/code-rules`";
    expect(checkOwnership(found, map, "AGENTS.md").map((v) => v.path)).not.toContain(
      "packages/code-rules",
    );
  });
});

describe("ownership doc", () => {
  it("names AGENTS.md when the repo has no ownership doc yet", () => {
    const root = mkdtempSync(join(tmpdir(), "code-rules-"));
    writeFileSync(join(root, "package.json"), JSON.stringify({ workspaces: ["packages/*"] }));
    mkdirSync(join(root, "packages/a/src"), { recursive: true });
    writeFileSync(join(root, "packages/a/package.json"), JSON.stringify({ name: "@demo/a" }));
    writeFileSync(join(root, "packages/a/src/index.ts"), "export const a = 1;\n");
    const hints = checkRepo(root).filter((v) => v.rule === "ownership-map");
    expect(hints.map((v) => v.message)).toEqual([
      "add a row to the ownership map in AGENTS.md: what domain it owns.",
    ]);
  });
});
