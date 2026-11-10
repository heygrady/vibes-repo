import { describe, expect, it } from "vite-plus/test";
import { brandSteps } from "../src/brand-release.ts";
import { release } from "../src/index.ts";
import { commit, NODE_MANIFEST, sh, tempRepo, write } from "./fixtures.ts";

/**
 * A brand (pkg-doctor docs/brands.md) with one kind: an announce step in the local stage, an
 * explicit no-op in the others.
 */
const BRAND = `export default {
  brandApi: 1,
  name: "demo",
  kinds: { "ts-widget": { manifest: "package.json", describe: "a widget" } },
  release: (pkg, stage) =>
    stage === "local"
      ? { name: "announce", run: (p) => "announced " + p.tag }
      : { name: "announce", noOp: "nothing to announce in " + stage },
};
`;

const VIBES = (brands: string[]) =>
  JSON.stringify({
    kind: "workbench",
    visibility: "private",
    publish: { strategy: "tags" },
    environments: { local: {} },
    brands,
  });

const quiet = { vars: { PATH: process.env.PATH, VIBES_HOOKS: "off" }, polls: 1, pollSeconds: 0 };

/** A repo whose web package records the brand's kind, with the brand installed (ignored by git). */
function brandRepo(brands: string[], install = true): string {
  const root = tempRepo();
  write(root, ".gitignore", "node_modules\n");
  write(root, "vibes.json", VIBES(brands));
  const kind = JSON.parse(NODE_MANIFEST) as Record<string, unknown>;
  write(
    root,
    "packages/web/package.json",
    JSON.stringify({ ...kind, vibes: { kind: "ts-widget" } }),
  );
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore(repo): brand");
  if (install) {
    write(
      root,
      "node_modules/@demo/brand/package.json",
      '{ "type": "module", "exports": "./index.js" }',
    );
    write(root, "node_modules/@demo/brand/index.js", BRAND);
  }
  return root;
}

describe("a brand's release steps", () => {
  it("run in the stage they belong to, printed like a built-in step", () => {
    const root = brandRepo(["@demo/brand"]);
    commit(root, "packages/store/a.py", "a", "feat(store): a");
    const lines = release(root, quiet);
    expect(lines).toContain("  demo/announce web: run (announced web@0.0.0)");
    // The other stages are no-ops here, so the brand is not asked about them.
    expect(lines.filter((l) => l.includes("demo/"))).toHaveLength(1);
    expect(lines.indexOf("  demo/announce web: run (announced web@0.0.0)")).toBeLessThan(
      lines.indexOf("github: no-op: no upstream (git remote origin is not set)"),
    );
  });

  it("print a brand's explicit no-op for a stage", () => {
    const lines: string[] = [];
    brandSteps(brandRepo(["@demo/brand"]))("github", (l) => lines.push(l));
    expect(lines).toEqual(["  demo/announce web: no-op: nothing to announce in github"]);
  });

  it("stop the release before anything runs when a declared brand is not installed", () => {
    const root = brandRepo(["@demo/brand"], false);
    expect(() => release(root, quiet)).toThrow(
      /@demo\/brand is declared in vibes.json but not installed/,
    );
    expect(sh(root, "tag", "--list")).toBe("");
  });
});
