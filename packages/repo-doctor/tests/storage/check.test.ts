import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { parseSize } from "../../src/storage/asset.ts";
import { checkStorage } from "../../src/storage/check.ts";
import { tempDir } from "../temp.ts";

const TABLE = [
  "| Path | Designation | Record | Verified | Budget | Rebuild | Lease |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  "| `.local/store/blocks.sqlite` | keep | this | | 1 GiB | | |",
  "| `.local/cache/*` | cache | | | | `yarn x` (free) | |",
  "| `.local/work/*` | family | | | | | |",
  "| `.archive/corpus` | keep | external:tecmo | 2026-11-01 | | | |",
].join("\n");

/** A repo with the table and the given files (path to content). */
function repo(files: Record<string, string> = {}, table = TABLE): string {
  const dir = tempDir("storage-");
  const put = (p: string, c: string) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), c);
  };
  put("docs/storage.md", `# Storage\n\n${table}\n`);
  for (const [p, c] of Object.entries(files)) put(p, c);
  return dir;
}

const asset = (o: object) => JSON.stringify(o);
const rules = (r: ReturnType<typeof checkStorage>) =>
  r.findings.map((f) => `${f.rule} ${f.path}`).sort();
const at = { today: "2026-11-10", sizeOf: () => 0 };

describe("storage doctor", () => {
  it("is green when every asset is designated", () => {
    const dir = repo({
      ".local/store/blocks.sqlite": "x",
      ".local/cache/uv/f": "x",
      ".local/work/a/asset.json": asset({ designation: "scratch", lease: { until: "2026-11-17" } }),
    });
    const r = checkStorage(dir, { ...at, roots: [".local"] });
    expect(r.findings).toEqual([]);
    expect(r.counts).toMatchObject({ keep: 1, cache: 1, scratch: 1 });
    expect(r.soleCopies).toEqual([".local/store/blocks.sqlite"]);
  });

  it("flags undesignated assets, loose files and unlisted family children", () => {
    const dir = repo({ ".local/loose.txt": "x", ".local/work/b/f": "x", ".local/other/f": "x" });
    const r = checkStorage(dir, { ...at, roots: [".local"] });
    expect(rules(r)).toEqual([
      "storage-undesignated .local/loose.txt",
      "storage-undesignated .local/other",
      "storage-undesignated .local/work/b",
    ]);
  });

  it("passes over a link to a record this machine does not hold", () => {
    const table = TABLE + "\n| `.local/work/jobs` | family | | | | | |";
    const dir = repo({ ".local/work/jobs/a/f": "x" }, table);
    symlinkSync(join(dir, ".archive/labels/asset.json"), join(dir, ".local/work/jobs/asset.json"));
    expect(rules(checkStorage(dir, { ...at, roots: [".local"] }))).toEqual([
      "storage-undesignated .local/work/jobs/a",
    ]);
  });

  it("checks nested families even when the container itself has an asset record", () => {
    const table = TABLE + "\n| `.local/work/jobs` | family | | | | | |";
    const dir = repo(
      {
        ".local/work/jobs/asset.json": asset({
          designation: "scratch",
          lease: { until: at.today },
        }),
        ".local/work/jobs/untagged/f": "x",
        ".local/work/jobs/untagged/deeper/f": "x",
        ".local/work/jobs/tagged/asset.json": asset({
          designation: "scratch",
          lease: { until: at.today },
        }),
        ".local/work/jobs/tagged/payload/images/f": "x",
      },
      table,
    );
    expect(rules(checkStorage(dir, at))).toEqual([
      "storage-undesignated .local/work/jobs/untagged",
      "storage-undesignated .local/work/jobs/untagged/deeper",
    ]);
  });

  it("flags scratch alone when it runs past the default or its nearest configured family limit", () => {
    const table = [
      "| Path | Designation | Lease | Max lease |",
      "| --- | --- | --- | --- |",
      "| .local/work/* | family | | |",
      "| .local/work/jobs/* | family | | 5 days |",
      "| .local/work/jobs/reviews | family | | |",
      "| .local/work/jobs/reviews/replay | scratch | 2026-11-16 | |",
    ].join("\n");
    const dir = repo(
      {
        ".local/work/default/asset.json": asset({
          designation: "scratch",
          lease: { until: "2026-11-18" },
        }),
        ".local/work/jobs/ok/asset.json": asset({
          designation: "scratch",
          lease: { until: "2026-11-15" },
        }),
        ".local/work/jobs/reviews/replay": "x",
        ".local/work/cache/asset.json": asset({
          designation: "cache",
          rebuild: "render (minutes)",
          lease: { until: "2026-12-01" },
        }),
      },
      table,
    );
    const r = checkStorage(dir, at);
    expect(rules(r)).toEqual([
      "storage-lease-too-long .local/work/default",
      "storage-lease-too-long .local/work/jobs/reviews/replay",
    ]);
    expect(r.findings[0]?.message).toBe(
      "scratch lease ends 2026-11-18, over its 7-day limit by 1 day",
    );
  });

  it("flags an expired lease, and says whether it may be nuked", () => {
    const dir = repo({
      ".local/work/ok/asset.json": asset({
        designation: "checkout",
        record: "hf:org/ds@v1",
        verified: "2026-11-01",
        lease: { who: "a", why: "job", until: "2026-11-09" },
      }),
      ".local/work/sole/asset.json": asset({
        designation: "keep",
        record: "this",
        lease: { until: "2026-11-09" },
      }),
    });
    const r = checkStorage(dir, { ...at, roots: [".local"] });
    expect(rules(r)).toEqual([
      "storage-lease-expired .local/work/ok",
      "storage-lease-expired .local/work/sole",
    ]);
    expect(r.findings[0]!.message).toContain("deletable by policy");
    expect(r.findings[1]!.message).toContain("NOT deletable");
  });

  it("ends a lease when its ticket is closed", () => {
    const dir = repo({
      ".devnotes/tickets/closed/261101-x.md": "x",
      ".local/work/a/asset.json": asset({
        designation: "scratch",
        lease: { until: "2026-11-17", closes: "261101-x" },
      }),
    });
    expect(rules(checkStorage(dir, { ...at, roots: [".local"] }))).toEqual([
      "storage-lease-expired .local/work/a",
    ]);
  });

  it("requires a calendar deadline even when scratch names an open ticket", () => {
    const dir = repo({
      ".local/work/a/asset.json": asset({ designation: "scratch", lease: { closes: "261101-x" } }),
    });
    expect(rules(checkStorage(dir, at))).toEqual(["storage-no-lease .local/work/a"]);
  });

  it("flags a checkout whose system of record is missing, sole or unverified, or with no lease", () => {
    const lease = { who: "a", why: "b", until: "2027-01-01" };
    const dir = repo({
      ".local/work/none/asset.json": asset({ designation: "checkout", lease }),
      ".local/work/sole/asset.json": asset({ designation: "checkout", record: "this", lease }),
      ".local/work/unv/asset.json": asset({ designation: "checkout", record: "archive:x", lease }),
      ".local/work/nolease/asset.json": asset({
        designation: "checkout",
        record: "archive:x",
        verified: "2026-11-01",
      }),
    });
    expect(rules(checkStorage(dir, { ...at, roots: [".local"] }))).toEqual([
      "storage-no-lease .local/work/nolease",
      "storage-unverified .local/work/none",
      "storage-unverified .local/work/sole",
      "storage-unverified .local/work/unv",
    ]);
  });

  it("flags bad records: bad JSON, unknown designation, cache without rebuild", () => {
    const dir = repo({
      ".local/work/a/asset.json": "{",
      ".local/work/b/asset.json": asset({ designation: "stuff" }),
      ".local/work/c/asset.json": asset({ designation: "cache" }),
    });
    expect(rules(checkStorage(dir, { ...at, roots: [".local"] }))).toEqual([
      "storage-bad-record .local/work/a",
      "storage-bad-record .local/work/b",
      "storage-bad-record .local/work/c",
    ]);
  });

  it("accepts a gdrive: record and rejects one with an empty path", () => {
    const dir = repo({
      ".local/work/ok/asset.json": asset({
        designation: "checkout",
        record: "gdrive:media-guides",
        verified: "2026-12-17",
        lease: { who: "a", why: "b", until: "2099-01-01" },
      }),
      ".local/work/bad/asset.json": asset({ designation: "keep", record: "gdrive:" }),
    });
    expect(rules(checkStorage(dir, { ...at, roots: [".local"] }))).toEqual([
      "storage-bad-record .local/work/bad",
    ]);
  });

  it("measures only budgeted assets, and flags those over", () => {
    const dir = repo({ ".local/store/blocks.sqlite": "x" });
    const seen: string[] = [];
    const r = checkStorage(dir, {
      ...at,
      roots: [".local"],
      sizeOf: (p) => (seen.push(p), 3 * 2 ** 30),
    });
    expect(seen).toHaveLength(1);
    expect(rules(r)).toEqual(["storage-over-budget .local/store/blocks.sqlite"]);
    expect(r.findings[0]?.severity).toBe("warning"); // it never fails someone else's commit
    // the message gives usage and the overrun separately, so 3 GiB used is not read as 3 GiB over
    expect(r.findings[0]?.message).toMatch(/^3\.0 GiB used, over its budget of .* by \d+\.\d GiB$/);
  });

  it("flags an asset's own budget while its containing family is below budget", () => {
    const table = TABLE.replace("| family | | | | | |", "| family | | | 10 GiB | | |");
    const dir = repo(
      {
        ".local/work/run/asset.json": asset({ designation: "scratch", lease: { until: at.today } }),
        ".local/work/run/packets/asset.json": asset({
          designation: "cache",
          rebuild: "render (minutes)",
          budget: "1 GiB",
        }),
        ".local/work/run/packets/payload/one.jpg": "x",
      },
      table,
    );
    const seen: string[] = [];
    const r = checkStorage(dir, {
      ...at,
      sizeOf: (path) => (seen.push(path), 3 * 2 ** 30),
    });
    expect(seen).toEqual([join(dir, ".local/work"), join(dir, ".local/work/run/packets")]);
    expect(rules(r)).toEqual(["storage-over-budget .local/work/run/packets"]);
    expect(r.findings[0]?.message).toBe("3.0 GiB used, over its budget of 1 GiB by 2.0 GiB");
  });

  it("skips an unmounted archive and treats a symlink as a table-only asset", () => {
    const dir = repo({ ".local/store/blocks.sqlite": "x" });
    symlinkSync("/nonexistent-drive/x", join(dir, ".archive"));
    const r = checkStorage(dir, { ...at, roots: [".local", ".archive"] });
    expect(r.skipped).toEqual([".archive: not mounted or unreadable"]);
    expect(r.findings).toEqual([]);

    const mounted = repo({});
    const target = tempDir("drive-");
    mkdirSync(join(target, "models"));
    symlinkSync(target, join(mounted, ".archive"));
    symlinkSync("/elsewhere", join(target, "corpus"));
    expect(rules(checkStorage(mounted, { ...at, roots: [".archive"] }))).toEqual([
      "storage-undesignated .archive/models",
    ]);
  });
});

describe("parseSize", () => {
  it("reads binary and decimal units", () => {
    expect(parseSize("1 GiB")).toBe(2 ** 30);
    expect(parseSize("2GB")).toBe(2e9);
    expect(parseSize("lots")).toBeUndefined();
  });
});
