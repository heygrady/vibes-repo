import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { pyprojectKind, readKind, withKind } from "../src/index.ts";

const TOML = '[project]\nname = "x"\n\n[build-system]\nbuild-backend = "uv_build"\n';

describe("recording the kind", () => {
  it("adds vibes.kind to package.json, keeping what else vibes holds", () => {
    expect(JSON.parse(withKind("package.json", '{"name":"@x/a"}', "ts"))).toEqual({
      name: "@x/a",
      vibes: { kind: "ts" },
    });
    const both = withKind("package.json", '{"vibes":{"kind":"ts","other":1}}', "ts-cli");
    expect(JSON.parse(both)).toEqual({ vibes: { kind: "ts-cli", other: 1 } });
  });

  it("adds a [tool.vibes] table last, or sets kind in the one there", () => {
    const added = withKind("pyproject.toml", TOML, "py");
    expect(added).toBe(`${TOML}\n[tool.vibes]\nkind = "py"\n`);
    expect(withKind("pyproject.toml", added, "py-cli")).toBe(added.replace('"py"', '"py-cli"'));
    const other = '[tool.vibes]\nbrand = "m"\n\n[tool.x]\ny = 1\n';
    const set = withKind("pyproject.toml", other, "py");
    expect(pyprojectKind(set)).toBe("py");
    expect(set).toContain('brand = "m"\n\n[tool.x]');
  });

  it("reads it back from package.json first, then pyproject", () => {
    const root = mkdtempSync(join(tmpdir(), "repo-doctor-kind-"));
    mkdirSync(join(root, "a"));
    writeFileSync(join(root, "a/pyproject.toml"), withKind("pyproject.toml", TOML, "py"));
    expect(readKind(root, "a")).toBe("py");
    writeFileSync(join(root, "a/package.json"), withKind("package.json", "{}", "ts"));
    expect(readKind(root, "a")).toBe("ts");
    expect(readKind(root, "missing")).toBeUndefined();
  });
});
