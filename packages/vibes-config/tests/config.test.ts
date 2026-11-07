import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { declaredEnvironments, readVibesConfig } from "../src/config.ts";
import { checkHomes } from "../src/homes.ts";

function repo(text?: string): string {
  const root = mkdtempSync(join(tmpdir(), "vibes-config-"));
  if (text !== undefined) writeFileSync(join(root, "vibes.json"), text);
  return root;
}

const CONFIG = {
  kind: "workbench",
  visibility: "private",
  publish: { strategy: "tags", push: true },
  environments: { local: { memoryBudgetGiB: 8 }, "worker:5090": { host: "gpu-box" } },
};

describe("readVibesConfig", () => {
  it("returns the config when it is valid", () => {
    const read = readVibesConfig(repo(JSON.stringify(CONFIG)));
    expect(read.ok && read.config.publish.push).toBe(true);
  });

  it("says missing when there is no file", () => {
    const read = readVibesConfig(repo());
    expect(read.ok === false && read.missing).toBe(true);
  });

  it("reports bad JSON and schema errors without throwing", () => {
    const bad = readVibesConfig(repo("{"));
    expect(bad.ok === false && bad.errors[0]?.message).toMatch(/is not JSON/);
    const off = readVibesConfig(repo(JSON.stringify({ ...CONFIG, kind: "toy" })));
    expect(off.ok === false && off.errors[0]?.path).toBe("kind");
  });
});

describe("declaredEnvironments", () => {
  it("parses named instances", () => {
    expect(declaredEnvironments(CONFIG as never).map((e) => [e.class, e.name])).toEqual([
      ["local", undefined],
      ["worker", "5090"],
    ]);
  });
});

describe("checkHomes", () => {
  it("names the home of a key that belongs elsewhere", () => {
    const found = checkHomes(repo(), { ...CONFIG, environments: { "worker:5090": { slurm: {} } } });
    expect(found).toEqual([
      expect.objectContaining({ path: "environments.worker:5090.slurm", severity: "error" }),
    ]);
  });

  it("lets a model entry have a name, but not the repo", () => {
    const models = { index: { models: [{ name: "span-finder", path: "packages/span-finder" }] } };
    expect(checkHomes(repo(), models)).toEqual([]);
    expect(checkHomes(repo(), { name: "x" })[0]?.path).toBe("name");
  });

  it("warns when a docs pointer resolves to nothing", () => {
    const found = checkHomes(repo(), { environments: { local: { docs: "docs/nope.md" } } });
    expect(found).toEqual([expect.objectContaining({ severity: "warning" })]);
  });
});
