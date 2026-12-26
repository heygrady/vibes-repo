import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkStorage } from "../../src/storage/check.ts";
import { initWorkAssets } from "../../src/storage/init.ts";
import {
  SMALL_FILE_BYTES,
  smallFilesFindings,
  type SmallFilesOptions,
} from "../../src/storage/small-files.ts";
import { tempDir } from "../temp.ts";

describe("initWorkAssets and smallFilesFindings", () => {
  it("scaffolds missing asset.json under .local/work and .local/work/gpu-host while skipping symlinks", () => {
    const repo = tempDir("repo-doctor-init-");
    mkdirSync(join(repo, ".local/work/untagged-run"), { recursive: true });
    mkdirSync(join(repo, ".local/work/gpu-host/job-1"), { recursive: true });
    mkdirSync(join(repo, ".local/work/already-tagged"), { recursive: true });
    writeFileSync(
      join(repo, ".local/work/already-tagged/asset.json"),
      JSON.stringify({ designation: "keep" }),
    );
    const ext = tempDir("repo-doctor-ext-");
    symlinkSync(ext, join(repo, ".local/work/sym-link"));

    const created = initWorkAssets(repo, { today: "2026-12-16", leaseDays: 3 });
    expect(created).toEqual([".local/work/gpu-host/job-1", ".local/work/untagged-run"]);
    const rec = JSON.parse(
      readFileSync(join(repo, ".local/work/untagged-run/asset.json"), "utf8"),
    ) as { designation: string; lease: { until: string } };
    expect(rec.designation).toBe("scratch");
    expect(rec.lease.until).toBe("2026-12-19");
    expect(existsSync(join(ext, "asset.json"))).toBe(false);
  });

  it("warns on trees of small files, pictures and others, each with its fix", () => {
    const repo = tempDir("repo-doctor-small-");
    mkdirSync(join(repo, "docs"), { recursive: true });
    writeFileSync(
      join(repo, "docs/storage.md"),
      "| Path | Designation | Lease |\n| --- | --- | --- |\n| `.local/work/*` | scratch | 2026-12-22 |\n",
    );
    const imgs = join(repo, ".local/work/crops");
    const logs = join(repo, ".local/work/round-logs");
    mkdirSync(imgs, { recursive: true });
    mkdirSync(logs, { recursive: true });
    for (let i = 0; i < 6; i += 1) {
      writeFileSync(join(imgs, `img-${i}.jpg`), "x");
      writeFileSync(join(logs, `log-${i}.txt`), "y");
    }

    const report = checkStorage(repo, { today: "2026-12-16", roots: [".local"] });
    const findings = smallFilesFindings(repo, report, { threshold: 5 });
    expect(findings).toHaveLength(2);
    expect(findings.find((f) => f.path === ".local/work/crops")?.message).toContain(
      "vibes_store.image_shards",
    );
    expect(findings.find((f) => f.path === ".local/work/round-logs")?.message).toContain(
      "rig_core.compact.compact_round",
    );
  });

  it("says a tree once, for its outermost folder", () => {
    const repo = tempDir("repo-doctor-small-tree-");
    mkdirSync(join(repo, "docs"), { recursive: true });
    writeFileSync(
      join(repo, "docs/storage.md"),
      "| Path | Designation |\n| --- | --- |\n| `.local/work/*` | family |\n",
    );
    const record = JSON.stringify({ designation: "scratch", lease: { until: "2026-12-22" } });
    for (const dir of [".local/work/run", ".local/work/run/packets"]) {
      mkdirSync(join(repo, dir), { recursive: true });
      writeFileSync(join(repo, dir, "asset.json"), record);
    }
    for (let i = 0; i < 6; i += 1)
      writeFileSync(join(repo, `.local/work/run/packets/${i}.json`), "x");
    const report = checkStorage(repo, { today: "2026-12-16", roots: [".local"] });
    expect(smallFilesFindings(repo, report, { threshold: 5 }).map((f) => f.path)).toEqual([
      ".local/work/run",
    ]);
  });

  it("sees any file type in the archive, however deep, and leaves source and big files alone", () => {
    const repo = tempDir("repo-doctor-archive-small-");
    const put = (path: string, bytes = 1) => {
      mkdirSync(join(repo, path, ".."), { recursive: true });
      writeFileSync(join(repo, path), Buffer.alloc(bytes));
    };
    for (let i = 0; i < 6; i += 1) {
      put(`.archive/raw/vendor/bars/T${i}/2025/w1/r.json.zst`);
      put(`.archive/big/part-${i}.parquet`, SMALL_FILE_BYTES);
      put(`.archive/clone/src/f${i}.ts`);
    }
    put(".archive/clone/.git/HEAD");
    for (const name of ["raw", "big", "clone"])
      writeFileSync(
        join(repo, ".archive", name, "asset.json"),
        JSON.stringify({ designation: "keep" }),
      );
    const report = checkStorage(repo, { today: "2026-12-25", roots: [".archive"] });
    const paths = (options: SmallFilesOptions) =>
      smallFilesFindings(repo, report, { threshold: 5, ...options }).map((f) => f.path);
    expect(paths({})).toEqual([".archive/raw"]);

    const notes: string[] = [];
    expect(paths({ archiveMs: 0, note: (line) => notes.push(line) })).toEqual([]);
    expect(notes.join()).toMatch(/3 folder\(s\) not looked at/);
  });
});
