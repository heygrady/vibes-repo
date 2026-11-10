import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { BRAND_API, loadBrands } from "../../src/index.ts";

/** A repo declaring `brands`, with each of `installed` (name -> default export) in node_modules. */
function repo(brands: string[], installed: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "repo-doctor-brands-"));
  const vibes = { kind: "library", visibility: "private", publish: { strategy: "tags" } };
  writeFileSync(join(root, "vibes.json"), JSON.stringify({ ...vibes, environments: {}, brands }));
  writeFileSync(join(root, "package.json"), "{}");
  for (const [name, body] of Object.entries(installed)) {
    const dir = join(root, "node_modules", name);
    mkdirSync(dir, { recursive: true });
    const manifest = { name, type: "module", exports: "./index.js" };
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
    writeFileSync(join(dir, "index.js"), body);
  }
  return root;
}

const keys = (root: string) => loadBrands(root).findings.map((f) => f.key);

describe("loadBrands", () => {
  it("loads each declared brand in order, from the repo root", () => {
    const root = repo(["b-one", "b-two"], {
      "b-one": `export default { brandApi: ${BRAND_API}, name: "one" };`,
      "b-two": `export default { brandApi: ${BRAND_API}, name: "two", rules: [] };`,
    });
    const load = loadBrands(root);
    expect(load.findings).toEqual([]);
    expect(load.brands.map((b) => `${b.package} ${b.brand.name}`)).toEqual([
      "b-one one",
      "b-two two",
    ]);
  });

  it("reports one that throws while loading, and two with one name", () => {
    const root = repo(["b-bad", "b-one", "b-dup"], {
      "b-bad": 'throw new Error("boom");',
      "b-one": 'export default { brandApi: 1, name: "one" };',
      "b-dup": 'export default { brandApi: 1, name: "one" };',
    });
    expect(keys(root)).toEqual(["broken b-bad", "invalid b-dup"]);
    expect(loadBrands(root).brands.map((b) => b.package)).toEqual(["b-one"]);
  });

  it("declares nothing without a brands key or a valid vibes.json", () => {
    const root = repo([], {});
    writeFileSync(join(root, "vibes.json"), "{}");
    expect(loadBrands(root)).toEqual({ brands: [], findings: [] });
  });
});
