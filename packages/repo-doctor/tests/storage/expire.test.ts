import { existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkStorage } from "../../src/storage/check.ts";
import { expireStorage, type ExpireOptions } from "../../src/storage/expire.ts";
import { tempDir } from "../temp.ts";

function setupRepo(): string {
  const repo = tempDir("repo-doctor-expire-");
  mkdirSync(join(repo, "docs"), { recursive: true });
  writeFileSync(
    join(repo, "docs/storage.md"),
    [
      "# Storage",
      "",
      "| Path | Designation | Lease |",
      "| --- | --- | --- |",
      "| `.local/work/*` | scratch | 2026-12-22 |",
      "",
    ].join("\n"),
  );
  return repo;
}

function writePull(repo: string, rel: string, until: string, filename = "metrics.json"): string {
  const dir = join(repo, rel);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, filename), "data");
  writeFileSync(
    join(dir, "asset.json"),
    JSON.stringify({
      designation: "scratch",
      lease: { who: "vibes-scheduler pull", why: "job output", until },
    }),
  );
  return dir;
}

describe("nested scratch lease checks and expireStorage", () => {
  it("reports expired asset.json nested under .local/work/gpu-host/<job>", () => {
    const repo = setupRepo();
    writePull(repo, ".local/work/gpu-host/old-run", "2026-12-06");
    writePull(repo, ".local/work/gpu-host/live-run", "2026-12-20");

    const report = checkStorage(repo, { today: "2026-12-16", roots: [".local"] });
    const expired = report.findings.filter((f) => f.rule === "storage-lease-expired");
    expect(expired.map((f) => f.path)).toEqual([".local/work/gpu-host/old-run"]);
  });

  it("expires a container's children by their own leases, never the container", () => {
    const repo = setupRepo();
    writePull(repo, ".local/work/gpu-host", "2026-12-06"); // the container's own record has ended
    const old = writePull(repo, ".local/work/gpu-host/old-run", "2026-12-06");
    const live = writePull(repo, ".local/work/gpu-host/live-run", "2026-12-20");

    const res = expireStorage(repo, {
      today: "2026-12-16",
      roots: [".local"],
      apply: true,
      sizeOf: () => 1,
    });
    expect(res.removed.map((r) => r.path)).toEqual([".local/work/gpu-host/old-run"]);
    expect(res.skipped).toMatchObject([{ path: ".local/work/gpu-host" }]);
    expect([existsSync(old), existsSync(live)]).toEqual([false, true]);
  });

  it("keeps an expired folder with a live record deeper inside", () => {
    const repo = setupRepo();
    const dir = writePull(repo, ".local/work/old", "2026-12-06");
    writePull(repo, ".local/work/old/runs/live", "2026-12-20");
    const res = expireStorage(repo, { today: "2026-12-16", roots: [".local"], apply: true });
    expect(res.removed).toEqual([]);
    expect(existsSync(dir)).toBe(true);
  });

  it("dry-runs by default and deletes expired scratch when apply is true", () => {
    const repo = setupRepo();
    const oldDir = writePull(repo, ".local/work/gpu-host/old-run", "2026-12-06");

    const dry = expireStorage(repo, {
      today: "2026-12-16",
      roots: [".local"],
      sizeOf: () => 2 * 2 ** 30,
    });
    expect(dry.applied).toBe(false);
    expect(dry.removed).toHaveLength(1);
    expect(dry.bytesFreed).toBe(2 * 2 ** 30);
    expect(existsSync(oldDir)).toBe(true);

    const applied = expireStorage(repo, {
      today: "2026-12-16",
      roots: [".local"],
      apply: true,
      sizeOf: () => 2 * 2 ** 30,
    });
    expect(applied.applied).toBe(true);
    expect(applied.removed).toHaveLength(1);
    expect(existsSync(oldDir)).toBe(false);
  });

  it("skips weights unless includeWeights is true, and always skips registry-referenced and symlinked folders", () => {
    const repo = setupRepo();
    const weightsDir = writePull(
      repo,
      ".local/work/gpu-host/with-weights",
      "2026-12-06",
      "model.safetensors",
    );
    const lockedDir = writePull(repo, ".local/work/gpu-host/locked-run", "2026-12-06");
    mkdirSync(join(repo, "packages/demo/locks"), { recursive: true });
    writeFileSync(
      join(repo, "packages/demo/locks/registry.lock.json"),
      JSON.stringify({ versions: [{ version: "v1", weights: ".local/work/gpu-host/locked-run" }] }),
    );
    const outside = tempDir("repo-doctor-outside-");
    writeFileSync(
      join(outside, "asset.json"),
      JSON.stringify({ designation: "scratch", lease: { until: "2026-12-06" } }),
    );
    symlinkSync(outside, join(repo, ".local/work/gpu-host/sym-run"));

    const first = expireStorage(repo, {
      today: "2026-12-16",
      roots: [".local"],
      apply: true,
      sizeOf: () => 1024,
    });
    expect(first.removed).toHaveLength(0);
    expect(
      first.skipped.some((s) => s.path.endsWith("with-weights") && s.reason.includes("weights")),
    ).toBe(true);
    expect(
      first.skipped.some((s) => s.path.endsWith("locked-run") && s.reason.includes("registry")),
    ).toBe(true);
    expect(existsSync(weightsDir)).toBe(true);
    expect(existsSync(lockedDir)).toBe(true);

    const withWeights = expireStorage(repo, {
      today: "2026-12-16",
      roots: [".local"],
      apply: true,
      includeWeights: true,
      sizeOf: () => 1024,
    });
    expect(withWeights.removed.map((r) => r.path)).toEqual([".local/work/gpu-host/with-weights"]);
    expect(existsSync(weightsDir)).toBe(false);
    expect(existsSync(lockedDir)).toBe(true);
  });
});

describe("an expired folder that code names, and the fetch cache", () => {
  const rel = ".local/work/gpu-host/named-run";
  const run = (repo: string, over: ExpireOptions) =>
    expireStorage(repo, {
      today: "2026-12-16",
      roots: [".local"],
      apply: true,
      saveTo: "drive:expired",
      sizeOf: () => 2 ** 30,
      readerOf: () => "src/read.py",
      lastWrite: () => 0,
      openPaths: () => "n/elsewhere\n",
      fetch: null,
      ...over,
    });
  const cache = (file: (path: string) => string) => ({ dir: ".local/archive", file });

  it("stays, with its size and reader, in a repo with no fetch cache", () => {
    const repo = setupRepo();
    const dir = writePull(repo, rel, "2026-12-06");
    const res = run(repo, {});
    expect(res.skipped).toMatchObject([{ path: rel, bytes: 2 ** 30, reader: "src/read.py" }]);
    expect(existsSync(dir)).toBe(true);
  });

  it("is filed at its own path and removed where the repo can fetch it", () => {
    const repo = setupRepo();
    const dir = writePull(repo, rel, "2026-12-06");
    const filed: string[] = [];
    const res = run(repo, { fetch: cache((p) => (filed.push(p), `drive:repo/${p}`)) });
    expect(filed).toEqual([rel]);
    expect(res.removed).toMatchObject([{ path: rel, savedTo: `drive:repo/${rel}` }]);
    expect(existsSync(dir)).toBe(false);
  });

  it("stays when filing fails or a file in it is open", () => {
    const repo = setupRepo();
    const dir = writePull(repo, rel, "2026-12-06");
    const broken = cache(() => {
      throw new Error("does not match");
    });
    expect(run(repo, { fetch: broken }).skipped).toMatchObject([{ failed: true }]);
    const open = run(repo, { openPaths: () => `n${realpathSync(dir)}/metrics.json\n` });
    expect(open.skipped).toMatchObject([{ reason: "a file in it is open" }]);
    expect(run(repo, { openPaths: () => "" }).removed).toEqual([]);
    expect(existsSync(dir)).toBe(true);
  });

  it("leaves the fetch cache's folder to its own eviction", () => {
    const repo = setupRepo();
    const dir = writePull(repo, ".local/work/cache", "2026-12-06");
    const res = run(repo, { fetch: { dir: ".local/work/cache", file: () => "" } });
    expect([res.removed, res.skipped]).toEqual([[], []]);
    expect(existsSync(dir)).toBe(true);
  });
});

describe("`.archive` as a link into the fetch cache", () => {
  it("leaves it to the cache: one asset, never walked, `.archive` skipped", () => {
    const repo = setupRepo();
    mkdirSync(join(repo, "storage"));
    writeFileSync(
      join(repo, "storage/homes.json"),
      JSON.stringify({ cache: { dir: ".local/work/cache" } }),
    );
    const dir = writePull(repo, ".local/work/cache", "2026-12-20");
    writePull(repo, ".local/work/cache/fetched", "2026-12-06");
    symlinkSync(dir, join(repo, ".archive"));
    const report = checkStorage(repo, { today: "2026-12-16" });
    expect(report.assets.map((a) => a.path)).toEqual([".local/work/cache"]);
    expect(report.skipped).toEqual([expect.stringContaining("the fetch cache")]);
  });
});
