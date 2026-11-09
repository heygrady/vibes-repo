import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { caretRange, findLinks, pin } from "../../src/links/index.ts";
import { repo, ROOT_PYPROJECT } from "../fixtures.ts";

/** A consumer with rig-core declared and linked by path (no host needed: tags are given). */
function consumer(extra = ""): string {
  const toml = ROOT_PYPROJECT.replace(
    'dependencies = ["alpha"]',
    'dependencies = ["alpha", "rig-core"]',
  ).replace(
    "alpha = { workspace = true }",
    'alpha = { workspace = true }\nrig-core = { git = "ssh://git@github.com/heygrady/rig.git", tag = "rig-core@0.1.0", subdirectory = "packages/rig-core" }',
  );
  return repo({ "pyproject.toml": toml + extra });
}

const read = (root: string) => readFileSync(join(root, "pyproject.toml"), "utf8");

describe("pin --backend index (config only; nothing is published)", () => {
  it("turns a version into the caret range in PEP 440", () => {
    expect(caretRange("0.2.0")).toBe(">=0.2.0,<0.3.0");
    expect(caretRange("1.4.2")).toBe(">=1.4.2,<2");
  });

  it("declares the explicit index, points the source at it and writes a range", () => {
    const root = consumer();
    const done = pin(root, "rig-core", {
      backend: "index",
      index: "private",
      indexUrl: "https://gitlab.com/api/v4/projects/1/packages/pypi/simple",
      tag: "rig-core@0.2.0",
    });
    expect(done).toMatchObject({ language: "py" });
    const toml = read(root);
    expect(toml).toContain(
      '[[tool.uv.index]]\nname = "private"\nurl = "https://gitlab.com/api/v4/projects/1/packages/pypi/simple"\nexplicit = true\n',
    );
    expect(toml).toMatch(/^rig-core = \{ index = "private" \}$/m);
    expect(toml).toContain('  "rig-core>=0.2.0,<0.3.0",');
    expect(toml).not.toContain("git =");
    expect(findLinks(root)).toEqual([
      expect.objectContaining({ name: "rig-core", state: "pinned", target: "index private" }),
    ]);
  });

  it("takes the backend and index from vibes.json, so switching is configuration", () => {
    const root = consumer(
      '\n[[tool.uv.index]]\nname = "private"\nurl = "https://example.com/simple"\nexplicit = true\n',
    );
    writeFileSync(
      join(root, "vibes.json"),
      JSON.stringify({
        kind: "library",
        visibility: "private",
        publish: { strategy: "tags" },
        environments: { local: {} },
        crossRepo: { pin: { backend: "index", index: "private" } },
      }),
    );
    pin(root, "rig-core", { tag: "rig-core@1.0.0" });
    expect(read(root)).toMatch(/^rig-core = \{ index = "private" \}$/m);
    expect(read(root)).toContain('"rig-core>=1.0.0,<2"');
    expect(read(root).match(/\[\[tool\.uv\.index\]\]/g)).toHaveLength(1);
  });

  it("changes nothing without a declared index or its URL", () => {
    const root = consumer();
    const before = read(root);
    expect(
      pin(root, "rig-core", { backend: "index", index: "private", tag: "rig-core@0.2.0" }),
    ).toMatch(/pass --index-url/);
    expect(read(root)).toBe(before);
  });
});
