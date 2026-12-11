import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  parsePytestTable,
  readBaseline,
  readDeclaration,
  rootPrefixes,
} from "../src/declaration.ts";
import { startGuard } from "../src/session.ts";
import { tempDir } from "./temp.ts";

describe("parsePytestTable", () => {
  it("reads the roots and the baseline from [tool.pytest.ini_options]", () => {
    const text = `[project]
live_data_roots = ["not this table"]

[tool.pytest.ini_options]
testpaths = ["tests"]
live_data_roots = [
  ".archive",  # the drive's link
  '~/.cache/huggingface',
  "$HF_HOME",
]
live_data_baseline = "live-data-baseline.txt"

[tool.ruff]
`;
    expect(parsePytestTable(text)).toEqual({
      roots: [".archive", "~/.cache/huggingface", "$HF_HOME"],
      baseline: "live-data-baseline.txt",
    });
  });

  it("finds nothing when the table does not declare them", () => {
    expect(parsePytestTable('[tool.pytest.ini_options]\ntestpaths = ["tests"]\n')).toEqual({});
  });

  it("refuses a value it cannot read rather than skipping it", () => {
    expect(() => parsePytestTable("[tool.pytest.ini_options]\nlive_data_roots = 3\n")).toThrow(
      /live_data_roots/,
    );
  });
});

describe("readDeclaration", () => {
  it("is undefined with no declaration, so the guard stays inert", () => {
    const root = tempDir("live-data-decl-");
    expect(readDeclaration(root)).toBeUndefined();
    expect(startGuard(root)).toBeUndefined();
  });

  it("takes the Vitest config's provide when there is no pyproject declaration", () => {
    const root = tempDir("live-data-decl-");
    expect(readDeclaration(root, { roots: [".archive"], baseline: "b.txt" })).toEqual({
      roots: [".archive"],
      baseline: "b.txt",
      source: "vitest provide",
    });
  });

  it("refuses two homes for the roots", () => {
    const root = tempDir("live-data-decl-");
    writeFileSync(
      join(root, "pyproject.toml"),
      '[tool.pytest.ini_options]\nlive_data_roots = [".archive"]\n',
    );
    expect(readDeclaration(root)?.source).toBe("pyproject.toml");
    expect(() => readDeclaration(root, { roots: [".local/store"] })).toThrow(/keep one/);
  });
});

describe("rootPrefixes", () => {
  it("expands ~ and $VAR, skips an unset variable and resolves a relative root", () => {
    const root = tempDir("live-data-roots-");
    const prefixes = rootPrefixes(root, ["~/.cache/huggingface", "$HF", "$UNSET/x", "store/"], {
      HF: "/hf",
    });
    expect(prefixes).toEqual(
      [join(homedir(), ".cache/huggingface"), "/hf", join(root, "store")].sort(),
    );
  });

  it("guards a link's target too", () => {
    const root = tempDir("live-data-roots-");
    mkdirSync(join(root, "drive"));
    symlinkSync(join(root, "drive"), join(root, ".archive"));
    expect(rootPrefixes(root, [".archive"], {})).toEqual(
      [join(root, ".archive"), join(root, "drive")].sort(),
    );
  });
});

describe("readBaseline", () => {
  it("reads one test id a line, skipping comments and blanks", () => {
    const root = tempDir("live-data-base-");
    writeFileSync(join(root, "b.txt"), "# burning down\n\na.test.ts > reads\n");
    expect([...readBaseline(root, "b.txt")]).toEqual(["a.test.ts > reads"]);
    expect(readBaseline(root, undefined).size).toBe(0);
  });
});
