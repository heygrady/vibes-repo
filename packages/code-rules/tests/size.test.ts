import { describe, expect, it } from "vite-plus/test";
import { HARD_MAX_LINES, SOFT_MAX_LINES, checkSize } from "../src/rules/index.ts";
import { file, lines, workspace } from "./fixtures.ts";

const ws = workspace("packages/feeds");
const found = (count: number, exemptions = {}) =>
  checkSize([file(ws, "src/a.ts", lines(count))], exemptions).map((v) => v.severity);

describe("file-size", () => {
  it("is quiet up to the convention", () => {
    expect(found(SOFT_MAX_LINES)).toEqual([]);
  });

  it("warns past the convention and fails past the hard limit", () => {
    expect(found(SOFT_MAX_LINES + 1)).toEqual(["warning"]);
    expect(found(HARD_MAX_LINES)).toEqual(["warning"]);
    expect(found(HARD_MAX_LINES + 1)).toEqual(["error"]);
  });

  it("lets an exemption set the file's own limit, without warnings", () => {
    const exemption = { "packages/feeds/src/a.ts": { max: 700, reason: "one algorithm" } };
    expect(found(650, exemption)).toEqual([]);
    expect(found(701, exemption)).toEqual(["error"]);
  });

  it("warns about exemptions for files that are gone", () => {
    const stale = { "packages/feeds/src/gone.ts": { max: 600, reason: "r" } };
    expect(found(10, stale)).toEqual(["warning"]);
  });
});
