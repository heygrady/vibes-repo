import { describe, expect, it } from "vite-plus/test";
import {
  appendArrayItem,
  removeArrayItems,
  requirementName,
  sectionText,
  stringArray,
  stringValue,
  tableKeys,
} from "../src/index.ts";

const TOML = `[project]
name = "root"
dependencies = [
  "psycopg[binary]>=3", # extras keep their brackets
  "block-store",
]

[tool.uv.sources]
block-store = { workspace = true }
`;

describe("reading", () => {
  it("reads sections, strings, arrays and table keys", () => {
    expect(stringValue(TOML, "project", "name")).toBe("root");
    expect(stringArray(TOML, "project", "dependencies")?.items).toEqual([
      "psycopg[binary]>=3",
      "block-store",
    ]);
    expect(tableKeys(TOML, "tool.uv.sources")).toEqual(["block-store"]);
    expect(sectionText(TOML, "missing")).toBe("");
    expect(requirementName("pypdfium2>=5")).toBe("pypdfium2");
  });
});

describe("editing an array", () => {
  it("appends a line and keeps the comments", () => {
    const found = stringArray(TOML, "project", "dependencies")!;
    const next = appendArrayItem(TOML, "dependencies", found, "new-dep");
    expect(next).toContain('  "block-store",\n  "new-dep",\n]');
    expect(next).toContain("# extras keep their brackets");
  });

  it("drops an item's own line only", () => {
    const found = stringArray(TOML, "project", "dependencies")!;
    const next = removeArrayItems(TOML, "dependencies", found, (i) => i === "block-store");
    expect(stringArray(next, "project", "dependencies")?.items).toEqual(["psycopg[binary]>=3"]);
    expect(next).toContain("# extras keep their brackets");
  });
});
