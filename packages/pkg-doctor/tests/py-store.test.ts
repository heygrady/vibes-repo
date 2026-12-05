import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces, createWorkspace, planWorkspace } from "../src/index.ts";
import { healthyRepo } from "./fixtures.ts";

const DIR = "packages/foo-store";
const read = (root: string, path: string) => readFileSync(join(root, DIR, path), "utf8");

describe("the py-store template", () => {
  it("lists the tree: py-cli plus the contracts, reader, catalog, store, tests and docs", () => {
    const plan = planWorkspace(healthyRepo(), "py-store", DIR, "Foo data");
    expect(plan.files.map((f) => f.path.replace(`${DIR}/`, "")).toSorted()).toEqual([
      "README.md",
      "docs/datasets.md",
      "docs/overview.md",
      "docs/reader.md",
      "docs/run.md",
      "pyproject.toml",
      "src/foo_store/__init__.py",
      "src/foo_store/catalog.py",
      "src/foo_store/cli.py",
      "src/foo_store/commands/__init__.py",
      "src/foo_store/commands/publish.py",
      "src/foo_store/commands/status.py",
      "src/foo_store/commands/support.py",
      "src/foo_store/commands/verify.py",
      "src/foo_store/datasets.py",
      "src/foo_store/products.py",
      "src/foo_store/reader.py",
      "src/foo_store/store.py",
      "src/foo_store/toy.py",
      "tests/conftest.py",
      "tests/test_boundary.py",
      "tests/test_cli.py",
      "tests/test_conformance.py",
      "tests/test_products.py",
      "tests/test_reader.py",
      "tests/test_store.py",
    ]);
    expect(plan.registersWithUv).toBe(true);
  });

  it("depends on vibes-store by git tag outside vibes-repo, and is on policy", () => {
    const root = healthyRepo();
    expect(createWorkspace(root, "py-store", DIR, "Foo data")).toBe("foo-store");
    const toml = read(root, "pyproject.toml");
    expect(toml).toContain('"vibes-store"');
    expect(toml).toMatch(
      /\[tool\.uv\.sources\]\nvibes-store = \{ git = "https:\/\/github\.com\/heygrady\/vibes-repo\.git", tag = "store@\d+\.\d+\.\d+", subdirectory = "packages\/store" \}/,
    );
    expect(toml).toContain('foo-store = "foo_store.cli:main"');
    expect(toml).toContain("duckdb==1.4.2");
    expect(checkWorkspaces(root)).toEqual([]);
  });

  it("uses the workspace member when the repo has vibes-store itself", () => {
    const root = healthyRepo({
      "packages/store/pyproject.toml": '[project]\nname = "vibes-store"\nversion = "0.4.0"\n',
      "packages/store/src/vibes_store/__init__.py": '"""store"""\n',
    });
    createWorkspace(root, "py-store", DIR, "Foo data");
    expect(read(root, "pyproject.toml")).toContain("vibes-store = { workspace = true }");
  });

  it("names the package in the code, the tests and the docs", () => {
    const root = healthyRepo();
    createWorkspace(root, "py-store", DIR, "Foo data");
    expect(read(root, "src/foo_store/store.py")).toContain('CATALOG_FILE = "foo-store.sqlite"');
    expect(read(root, "tests/test_boundary.py")).toContain("# foo-store: direct");
    expect(read(root, "tests/test_cli.py")).toContain("version('foo-store')");
    expect(read(root, "docs/overview.md")).toContain("`.local/data/foo-store`");
    for (const text of ["README.md", "docs/run.md", "src/foo_store/__init__.py"])
      expect(read(root, text)).not.toMatch(/@(module|leaf|name|desc)@|§/);
  });

  it("prints the storage.md row for the owner and writes nothing outside the package", () => {
    const root = healthyRepo();
    const plan = planWorkspace(root, "py-store", DIR, "Foo data");
    expect(plan.notes.join("\n")).toContain("docs/storage.md Datasets table");
    expect(plan.notes.join("\n")).toContain("| `readings` (toy: replace it) | `foo-store` |");
    createWorkspace(root, "py-store", DIR, "Foo data");
    expect(existsSync(join(root, "docs/storage.md"))).toBe(false);
  });
});
