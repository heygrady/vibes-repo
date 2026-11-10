import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { checkRepo, fixRepo } from "../src/check.ts";
import { main } from "../src/main.ts";
import { ALPHA_PYPROJECT, healthyRepo } from "./fixtures.ts";

const pkg = (name: string, deps: Record<string, string> = {}) =>
  JSON.stringify({ name, exports: { ".": "./src/index.ts" }, dependencies: deps });

/** Off at both layers: an internal dep by range, an unregistered virtual member, no READMEs. */
function offRepo(): string {
  return healthyRepo({
    "packages/a/package.json": pkg("@demo/a"),
    "packages/b/package.json": pkg("@demo/b", { "@demo/a": "^1.0.0" }),
    "packages/virt/pyproject.toml": `${ALPHA_PYPROJECT.replaceAll("alpha", "virt")}\n[tool.uv]\npackage = false\n`,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("checkRepo", () => {
  it("reports the repo layer alone: no package-layer rule (README, ESM, docs)", () => {
    const found = checkRepo(offRepo(), { locks: false }).map((f) => `${f.rule} ${f.path}`);
    expect(found).toEqual([
      "uv-member packages/virt",
      "uv-root-dependency packages/virt",
      "uv-source packages/virt",
      "node-internal-dep packages/b",
      "python-virtual packages/virt",
    ]);
  });
});

describe("fixRepo", () => {
  it("applies the repo fixes it is handed and leaves the package's own shape alone", () => {
    const root = offRepo();
    fixRepo(
      root,
      checkRepo(root, { locks: false }).filter((f) => f.fixable),
    );
    const b = JSON.parse(readFileSync(join(root, "packages/b/package.json"), "utf8"));
    expect(b.dependencies).toEqual({ "@demo/a": "workspace:*" });
    expect(b.type).toBeUndefined();
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).toContain('"packages/virt"');
    expect(checkRepo(root, { locks: false }).map((f) => f.rule)).toEqual(["python-virtual"]);
  });
});

describe("repo-doctor check", () => {
  async function inRepo(root: string): Promise<{ code: number; out: string }> {
    const out: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
    const here = process.cwd();
    process.chdir(root);
    try {
      return { code: await main(["check"]), out: out.join("\n") };
    } finally {
      process.chdir(here);
    }
  }

  it("prints ok and exits 0 for a repo on policy", async () => {
    expect(await inRepo(healthyRepo())).toEqual({ code: 0, out: "repo-doctor: ok" });
  });

  it("prints the findings with the umbrella's fix hint, and exits 1 on errors", async () => {
    const { code, out } = await inRepo(offRepo());
    expect(code).toBe(1);
    expect(out).toContain("(fixable: pkg-doctor fix)");
    expect(out).toContain("repo-doctor: 4 error(s), 1 warning(s)");
    expect(out).not.toContain("readme");
  });
});
