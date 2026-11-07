import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { excepted, readExceptions } from "../../src/deps/exceptions.ts";
import { checkWorkspaces } from "../../src/index.ts";
import { healthyRepo, repo } from "../fixtures.ts";

describe("dependency exceptions", () => {
  it("match a package by name or glob, a rule, and optionally folders", () => {
    const list = [
      { package: "@types/*", rule: "dependency-unused", reason: "type-only" },
      { package: "torch", rule: "dependency-undeclared", paths: ["tools/*"], reason: "GPU image" },
    ];
    expect(excepted(list, "dependency-unused", "@types/node", "packages/x")).toBe(true);
    expect(excepted(list, "dependency-undeclared", "@types/node", "packages/x")).toBe(false);
    expect(excepted(list, "dependency-undeclared", "torch", "tools/gpu")).toBe(true);
    expect(excepted(list, "dependency-undeclared", "torch", "packages/x")).toBe(false);
  });

  it("refuses an entry without a reason or with an unknown rule: a config error", () => {
    const root = repo({
      "pkg-doctor.json": JSON.stringify({
        dependencies: {
          exceptions: [
            { package: "a", rule: "dependency-unused" },
            { package: "b", rule: "nope", reason: "x" },
          ],
        },
      }),
    });
    expect(readExceptions(root).problems.map((p) => p.message)).toEqual([
      "dependencies.exceptions[0] (a): every exception says why (reason).",
      expect.stringMatching(/^dependencies\.exceptions\[1\] \(b\): rule must be one of/),
    ]);
  });

  it("silence the findings they cover in the check", () => {
    const root = healthyRepo({ "packages/alpha/src/alpha/a.py": "import torch\n" });
    expect(checkWorkspaces(root).map((f) => f.key)).toEqual(["undeclared torch"]);
    writeFileSync(
      join(root, "pkg-doctor.json"),
      JSON.stringify({
        dependencies: {
          exceptions: [
            { package: "torch", rule: "dependency-undeclared", reason: "runs in the GPU image" },
          ],
        },
      }),
    );
    expect(checkWorkspaces(root)).toEqual([]);
  });
});
