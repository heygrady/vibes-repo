import { describe, expect, it } from "vite-plus/test";
import {
  binEntries,
  checkManifestParity,
  distToSource,
  expectedSourceBin,
  expectedSourceExports,
  exportSpecifiers,
} from "../src/index.ts";

describe("verify-manifest", () => {
  it("maps published dist paths back to src TypeScript paths", () => {
    expect(distToSource("./dist/index.js")).toBe("./src/index.ts");
    expect(distToSource("./dist/cli.mjs")).toBe("./src/cli.ts");
    expect(distToSource("./dist/sub/mod.cjs")).toBe("./src/sub/mod.ts");
    expect(distToSource("./schema.json")).toBe("./schema.json");
  });

  it("derives expected workspace exports from publishConfig.exports", () => {
    expect(
      expectedSourceExports({
        ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
        "./setup": { types: "./dist/setup.d.ts", default: "./dist/setup.js" },
      }),
    ).toEqual({
      ".": "./src/index.ts",
      "./setup": "./src/setup.ts",
    });

    expect(
      expectedSourceExports({
        ".": {
          types: "./dist/index.d.ts",
          import: "./dist/esm/index.js",
          require: "./dist/cjs/index.cjs",
        },
      }),
    ).toEqual({
      ".": {
        import: "./src/esm/index.ts",
        require: "./src/cjs/index.ts",
      },
    });
  });

  it("derives expected workspace bin from publishConfig.bin", () => {
    expect(expectedSourceBin("./dist/cli.js")).toBe("./src/cli.ts");
    expect(expectedSourceBin({ "vibes-publish": "./dist/cli.js" })).toEqual({
      "vibes-publish": "./src/cli.ts",
    });
  });

  it("reports parity failures when exports or bin drift from publishConfig", () => {
    expect(
      checkManifestParity("publish", {
        exports: { ".": "./src/index.ts" },
        bin: { "vibes-publish": "./src/cli.ts" },
        publishConfig: {
          exports: { ".": { types: "./dist/index.d.ts", default: "./dist/index.js" } },
          bin: { "vibes-publish": "./dist/cli.js" },
        },
      }),
    ).toEqual([]);

    expect(
      checkManifestParity("neat", {
        exports: { ".": "./src/index.ts" },
        publishConfig: {
          exports: {
            ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
            "./extra": { types: "./dist/extra.d.ts", default: "./dist/extra.js" },
          },
        },
      }),
    ).toEqual(["neat: exports and publishConfig.exports differ"]);

    expect(
      checkManifestParity("repo-doctor", {
        name: "@heygrady/repo-doctor",
        bin: "./src/cli.ts",
        publishConfig: { bin: { "repo-doctor": "./dist/cli.js" } },
      }),
    ).toEqual([]);

    expect(
      checkManifestParity("cli", {
        bin: { tool: "./src/old.ts" },
        publishConfig: { bin: { tool: "./dist/cli.js" } },
      }),
    ).toEqual(["cli: bin and publishConfig.bin differ"]);
  });

  it("skips parity check when publishConfig does not override exports or bin", () => {
    expect(
      checkManifestParity("engine", {
        exports: { ".": { import: "./dist/esm/index.js" } },
        publishConfig: { access: "restricted" },
      }),
    ).toEqual([]);
  });

  it("extracts importable export specifiers and skips non-JS assets and wildcards", () => {
    expect(
      exportSpecifiers("@demo/kit", {
        ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
        "./setup": { types: "./dist/setup.d.ts", default: "./dist/setup.js" },
        "./package.json": "./package.json",
        "./schema.json": "./vibes.schema.json",
        "./*": "./dist/*.js",
      }),
    ).toEqual(["@demo/kit", "@demo/kit/setup"]);

    expect(exportSpecifiers("@demo/single", "./dist/index.js")).toEqual(["@demo/single"]);
    expect(
      exportSpecifiers("@demo/vitest", { ".": "./dist/index.js", "./setup": "./dist/setup.js" }, [
        "./setup",
      ]),
    ).toEqual(["@demo/vitest"]);
    expect(exportSpecifiers("@demo/none", undefined)).toEqual([]);
  });

  it("normalizes string and record bin entries", () => {
    expect(binEntries("@demo/tool", "./dist/cli.js")).toEqual([["tool", "./dist/cli.js"]]);
    expect(binEntries("@demo/tool", { a: "./dist/a.js", b: "./dist/b.js" })).toEqual([
      ["a", "./dist/a.js"],
      ["b", "./dist/b.js"],
    ]);
    expect(binEntries("@demo/tool", undefined)).toEqual([]);
  });
});
