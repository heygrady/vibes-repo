import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { publishedName, renameForPublish } from "../../src/links/index.ts";
import { repo } from "../fixtures.ts";

/** A hybrid TS+Python ML repo in small: corpus and corpus-units, one importing the other. */
function scans(yarnrc?: string): string {
  const root = repo({
    "package.json": JSON.stringify({ name: "example-ml", private: true }),
    ...(yarnrc ? { ".yarnrc.yml": yarnrc } : {}),
    "packages/corpus-units/package.json": JSON.stringify({
      name: "@example-ml/corpus-units",
      version: "0.3.0",
      private: true,
    }),
    "packages/corpus/package.json": JSON.stringify({
      name: "@example-ml/corpus",
      dependencies: { "@example-ml/corpus-units": "workspace:*" },
    }),
    "packages/corpus/src/a.ts": `import { split } from "@example-ml/corpus-units";\nimport x from "@example-ml/corpus-units/rows";\n`,
    "packages/corpus/README.md": "Uses `@example-ml/corpus-units` and `@example-ml/corpus`.\n",
    "yarn.lock": `"@example-ml/corpus-units@workspace:*":\n`,
  });
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  return root;
}

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

describe("rename for publish", () => {
  it("names a workspace @<owner>/<repo>-<folder>, the owner from .yarnrc.yml's one scope", () => {
    expect(publishedName(scans(), "packages/corpus-units")).toBe(
      "@heygrady/example-ml-corpus-units",
    );
    const org = scans(
      'npmScopes:\n  neat-evolution:\n    npmRegistryServer: "https://npm.pkg.github.com"\n',
    );
    expect(publishedName(org, "packages/corpus")).toBe("@neat-evolution/example-ml-corpus");
  });

  it("renames the name, dependency keys, imports and docs; never a longer name; not the lock", () => {
    const root = scans();
    const done = renameForPublish(root, "packages/corpus-units");
    if (typeof done === "string") throw new Error(done);
    expect(done.to).toBe("@heygrady/example-ml-corpus-units");
    expect(done.changed.toSorted()).toEqual([
      "packages/corpus-units/package.json",
      "packages/corpus/README.md",
      "packages/corpus/package.json",
      "packages/corpus/src/a.ts",
    ]);
    expect(read(root, "packages/corpus/src/a.ts")).toContain(
      'from "@heygrady/example-ml-corpus-units/rows"',
    );
    expect(read(root, "packages/corpus/README.md")).toContain("and `@example-ml/corpus`.");
    expect(read(root, "yarn.lock")).toContain("@example-ml/corpus-units@");
    expect(done.todo[0]).toMatch(/drop "private": true/);
    expect(done.sync).toEqual([["yarn"]]);
  });

  it("does not touch the shorter name's prefix of a longer one", () => {
    const root = scans();
    const done = renameForPublish(root, "packages/corpus");
    if (typeof done === "string") throw new Error(done);
    expect(read(root, "packages/corpus/src/a.ts")).toContain('"@example-ml/corpus-units"');
    expect(read(root, "packages/corpus/package.json")).toContain(
      '"name":"@heygrady/example-ml-corpus"',
    );
  });

  it("refuses a folder with no package.json, and a name that is already right", () => {
    const root = scans();
    expect(renameForPublish(root, "packages/nope")).toMatch(/only TS packages/);
    expect(renameForPublish(root, "packages/corpus", "@example-ml/corpus")).toMatch(/already/);
  });
});
