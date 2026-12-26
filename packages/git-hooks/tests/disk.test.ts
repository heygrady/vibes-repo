import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { diskLines } from "../src/disk.ts";
import { tempRepo } from "./fixtures.ts";

const over = { size: () => "disk: over its size", floor: () => undefined };

describe("diskLines", () => {
  beforeEach(() => vi.stubEnv("CI", ""));
  afterEach(() => vi.unstubAllEnvs());

  it("says a project is over its size once a day, and the floor every time", () => {
    const root = tempRepo();
    expect(diskLines(root, over, "2026-12-26")).toEqual(["disk: over its size"]);
    expect(diskLines(root, over, "2026-12-26")).toEqual([]);
    expect(diskLines(root, over, "2026-12-27")).toEqual(["disk: over its size"]);
    const low = { size: () => undefined, floor: () => "disk: under the floor" };
    expect(diskLines(root, low, "2026-12-27")).toEqual(["disk: under the floor"]);
    expect(diskLines(root, low, "2026-12-27")).toEqual(["disk: under the floor"]);
  });

  it("is quiet in CI, with nothing to say, and when looking fails", () => {
    const root = tempRepo();
    const quiet = { size: () => undefined, floor: () => undefined };
    expect(diskLines(root, quiet)).toEqual([]);
    const broken = {
      size: () => {
        throw new Error("no such folder");
      },
      floor: () => undefined,
    };
    expect(diskLines(root, broken)).toEqual([]);
    vi.stubEnv("CI", "true");
    expect(diskLines(root, over)).toEqual([]);
  });
});
