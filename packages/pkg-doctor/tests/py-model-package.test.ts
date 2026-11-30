import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces, createWorkspace, planWorkspace } from "../src/index.ts";
import { outputStem } from "../src/templates/py-model-package.ts";
import { healthyRepo } from "./fixtures.ts";

const DIR = "packages/foo-model";

describe("the py-model-package template", () => {
  it("lists the tree: the stable interface, features/, tests mirroring src/, docs", () => {
    const plan = planWorkspace(healthyRepo(), "py-model-package", DIR, "What foo decides");
    expect(plan.files.map((f) => f.path.replace(`${DIR}/`, "")).toSorted()).toEqual([
      "README.md",
      "docs/contract.md",
      "docs/foo-model.md",
      "docs/registry.md",
      "pyproject.toml",
      "src/foo_model/__init__.py",
      "src/foo_model/features/__init__.py",
      "src/foo_model/features/contract.py",
      "src/foo_model/features/registry.py",
      "tests/features/test_contract.py",
      "tests/features/test_registry.py",
      "tests/test_interface.py",
    ]);
    expect(plan.registersWithUv).toBe(true);
  });

  it("makes the interface names customers import, and nothing from a part that is absent", () => {
    const root = healthyRepo();
    createWorkspace(root, "py-model-package", DIR, "What foo decides");
    const init = readFileSync(join(root, DIR, "src/foo_model/__init__.py"), "utf8");
    expect(init).toContain(
      '__all__ = ["CONTRACT_VERSION", "MODEL", "SERVICE", "FooOutput", "read_layer", "registry"]',
    );
    for (const absent of ["trainer", "miner", "annotator", "service"])
      expect(existsSync(join(root, DIR, `src/foo_model/features/${absent}.py`))).toBe(false);
    const doc = readFileSync(join(root, DIR, "docs/foo-model.md"), "utf8");
    expect(doc).toContain("| trainer   | absent  |");
  });

  it("depends on rig-core only, pinned to a release tag, on the uv build backend, on policy", () => {
    const root = healthyRepo();
    expect(createWorkspace(root, "py-model-package", DIR, "What foo decides")).toBe("foo-model");
    const toml = readFileSync(join(root, DIR, "pyproject.toml"), "utf8");
    expect(toml).toContain('dependencies = ["rig-core"]');
    expect(toml).toMatch(
      /\[tool\.uv\.sources\]\nrig-core = \{ git = "https:\/\/github\.com\/heygrady\/vibes-model\.git", tag = "rig-core@\d+\.\d+\.\d+", subdirectory = "packages\/rig-core" \}/,
    );
    expect(toml).not.toContain("path =");
    expect(toml).toContain('build-backend = "uv_build"');
    expect(toml).not.toContain("hatch");
    expect(toml).not.toContain("[project.scripts]");
    // a pinned release tag is the cross-repo policy's default: no link warning
    expect(checkWorkspaces(root)).toEqual([]);
  });

  it("names the output type from the leaf", () => {
    expect(outputStem("foo-model")).toBe("Foo");
    expect(outputStem("page-skip")).toBe("PageSkip");
  });
});
