import { describe, expect, it } from "vite-plus/test";
import { checkVibesConfig } from "../../src/rules/vibes.ts";
import { repo } from "../fixtures.ts";

const VALID = {
  kind: "workbench",
  visibility: "private",
  publish: { strategy: "tags", push: true },
  environments: { local: {}, "worker:5090": { host: "gpu-box" } },
};

const rules = (root: string) => checkVibesConfig(root).map((f) => [f.rule, f.severity, f.key]);

describe("checkVibesConfig", () => {
  it("is quiet for a valid vibes.json", () => {
    expect(checkVibesConfig(repo({ "vibes.json": JSON.stringify(VALID) }))).toEqual([]);
  });

  it("warns, never fails, when a repo has none yet", () => {
    expect(rules(repo({ "vibes.json": null }))).toEqual([["vibes-config", "warning", "missing"]]);
  });

  it("fails on schema errors, naming the path", () => {
    const root = repo({ "vibes.json": JSON.stringify({ ...VALID, visibility: "secret" }) });
    expect(rules(root)).toEqual([["vibes-config", "error", "visibility"]]);
  });

  it("says where a copied key lives instead of only 'unknown key'", () => {
    const root = repo({ "vibes.json": JSON.stringify({ ...VALID, workspaces: ["packages/*"] }) });
    const found = checkVibesConfig(root);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ rule: "vibes-home", severity: "error" });
    expect(found[0]?.message).toMatch(/package\.json workspaces/);
  });

  it("cross-checks apps, models and registry destinations against the repo", () => {
    const root = repo({
      "package.json": "{}",
      "vibes.json": JSON.stringify({
        ...VALID,
        publish: { strategy: "registry", destinations: ["github-packages"] },
        apps: { "apps/site": { host: "cloudflare" } },
        index: { models: [{ name: "span-finder", path: "packages/span-finder" }] },
      }),
    });
    expect(rules(root).map((r) => r[2])).toEqual([
      "apps apps/site",
      "model span-finder",
      "app-class",
      "destinations",
    ]);
  });

  it("fails while pkg-doctor.json still holds the pin defaults that moved", () => {
    const root = repo({
      "vibes.json": JSON.stringify(VALID),
      "pkg-doctor.json": JSON.stringify({ pin: { backend: "index" } }),
    });
    expect(rules(root)).toEqual([["vibes-config", "error", "moved pin"]]);
  });
});
