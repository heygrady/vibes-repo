import { describe, expect, it } from "vite-plus/test";
import { floorNote, readSize, recordSize, sizeNote } from "../../src/storage/size-note.ts";
import { repo } from "../fixtures.ts";

const GIB = 2 ** 30;
const day = (d: number): Date => new Date(Date.UTC(2026, 11, d, 4, 30));

describe("the project size note", () => {
  it("says how far over a project was, and what grew since an earlier day", () => {
    const root = repo({});
    recordSize(root, { bytes: 30 * GIB, budget: 10 * GIB }, { ".local/work/a": GIB }, day(24));
    expect(sizeNote(root, day(24).getTime())).toContain("Largest: .local/work/a 1.0 GiB");
    const now = { ".local/work/a": GIB, ".local/work/b": 3 * GIB, ".local/x": GIB / 10 };
    recordSize(root, { bytes: 33 * GIB, budget: 10 * GIB }, now, day(25));
    recordSize(root, { bytes: 33 * GIB, budget: 10 * GIB }, now, day(25)); // a second look that day
    expect(readSize(root)?.before?.at).toBe(day(24).toISOString());
    expect(sizeNote(root, day(25).getTime())).toBe(
      "disk: this project held 33.0 GiB of its 10.0 GiB on 12-25. " +
        "Grew since 12-24: .local/work/b +3.0 GiB. " +
        "Before a step that writes a lot here: disk-upkeep skill, references/contract.md",
    );
  });

  it("is quiet within the size, before any measurement, and when the measurement is old", () => {
    const root = repo({});
    expect(sizeNote(root)).toBeUndefined();
    recordSize(root, { bytes: 9 * GIB, budget: 10 * GIB }, {}, day(25));
    expect(sizeNote(root, day(25).getTime())).toBeUndefined();
    recordSize(root, { bytes: 12 * GIB, budget: 10 * GIB }, {}, day(25));
    expect(sizeNote(root, day(29).getTime())).toBeUndefined();
  });

  it("names the floor only when the disk is under it", () => {
    expect(floorNote("/", () => 16 * GIB)).toBeUndefined();
    expect(floorNote("/", () => 9 * GIB)).toContain("9.0 GiB free on this machine, under the 15.0");
  });
});
