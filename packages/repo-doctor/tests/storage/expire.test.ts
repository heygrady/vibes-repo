import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkStorage } from "../../src/storage/check.ts";
import { expireStorage, type ExpireOptions } from "../../src/storage/expire.ts";
import { readFiled, type Filed } from "../../src/storage/fetch-cache.ts";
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
  const cache = (one: (path: string) => Filed, calls: string[][] = []) => ({
    dir: ".local/archive",
    file: (paths: readonly string[]) => {
      calls.push([...paths]);
      return new Map(paths.map((p) => [p, one(p)] as const));
    },
  });

  it("stays, with its size and reader, in a repo with no fetch cache", () => {
    const repo = setupRepo();
    const dir = writePull(repo, rel, "2026-12-06");
    const res = run(repo, {});
    expect(res.skipped).toMatchObject([{ path: rel, bytes: 2 ** 30, reader: "src/read.py" }]);
    expect(existsSync(dir)).toBe(true);
  });

  it("is filed at its own path, all of them in one call, and removed where they are there", () => {
    const repo = setupRepo();
    const bad = `${rel}-bad`;
    const dirs = [rel, bad].map((p) => writePull(repo, p, "2026-12-06"));
    const calls: string[][] = [];
    const one = (p: string): Filed => (p === bad ? { failed: "no" } : { at: `drive:repo/${p}` });
    const res = run(repo, { fetch: cache(one, calls) });
    expect(calls).toEqual([[rel, bad]]);
    expect(res.removed).toMatchObject([{ path: rel, savedTo: `drive:repo/${rel}` }]);
    expect(res.skipped).toEqual([{ path: bad, reason: "kept, not saved: no", failed: true }]);
    expect(dirs.map((d) => existsSync(d))).toEqual([false, true]);
  });

  it("stays when something wrote to it while it was being filed", () => {
    const repo = setupRepo();
    const dir = writePull(repo, rel, "2026-12-06");
    let wrote = 0;
    const file = cache((p) => ((wrote = Date.now() + 1000), { at: `drive:repo/${p}` }));
    const res = run(repo, { fetch: file, lastWrite: () => wrote });
    expect(res.skipped).toMatchObject([{ reason: "written while it was being saved" }]);
    expect(existsSync(dir)).toBe(true);
  });

  it("reads what the filing command said of each folder", () => {
    const said = readFiled(
      ["a/x", "a/y", "a/z"],
      "filed: drive:repo/a/x\n",
      "left out, never for Drive: 1 file(s)\nfailed: a/y: is a symlink\n",
    );
    expect(said.get("a/x")).toEqual({ at: "drive:repo/a/x" });
    expect(said.get("a/y")).toEqual({ failed: "is a symlink" });
    expect(said.get("a/z")).toHaveProperty("failed");
    expect(readFiled(["a/x"], "", "").get("a/x")).toHaveProperty("failed");
  });

  it("stays when filing fails or a file in it is open", () => {
    const repo = setupRepo();
    const dir = writePull(repo, rel, "2026-12-06");
    const broken = cache(() => ({ failed: "does not match" }));
    expect(run(repo, { fetch: broken }).skipped).toMatchObject([{ failed: true }]);
    const open = run(repo, { openPaths: () => `n${realpathSync(dir)}/metrics.json\n` });
    expect(open.skipped).toMatchObject([{ reason: "a file in it is open" }]);
    expect(run(repo, { openPaths: () => "" }).removed).toEqual([]);
    expect(existsSync(dir)).toBe(true);
  });

  it("leaves the fetch cache's folder to its own eviction", () => {
    const repo = setupRepo();
    const dir = writePull(repo, ".local/work/cache", "2026-12-06");
    const res = run(repo, { fetch: { dir: ".local/work/cache", file: () => new Map() } });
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

describe("a project over its budget", () => {
  const DAY = 86_400_000;
  /** A repo whose folders weigh 4 GiB each, last used that many days ago, with a 10 GiB budget. */
  const setup = (days: Record<string, number>, rows: string[] = []) => {
    const repo = setupRepo();
    const table = ["", "| Path | Over budget |", "| --- | --- |", "| `.` | 10 GiB |"];
    appendFileSync(
      join(repo, "docs/storage.md"),
      [...table, "| `.local/fill/*` | leaves |", ...rows, ""].join("\n"),
    );
    const now = Date.now();
    for (const [name, ago] of Object.entries(days)) {
      const dir = join(repo, ".local/fill", name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "data"), "x");
      utimesSync(join(dir, "data"), new Date(now - ago * DAY), new Date(now - ago * DAY));
    }
    const there = () => Object.keys(days).filter((n) => existsSync(join(repo, ".local/fill", n)));
    const run = (over: ExpireOptions = {}) =>
      expireStorage(repo, {
        roots: [".local"],
        apply: true,
        saveTo: "drive:expired",
        sizeOf: (abs) => (abs === repo ? there().length : 1) * 4 * 2 ** 30,
        readerOf: () => "src/read.py",
        openPaths: () => "n/elsewhere\n",
        fetch: {
          dir: ".local/archive",
          file: (paths) => new Map(paths.map((p) => [p, { at: `drive:repo/${p}` }])),
        },
        ...over,
      });
    return { repo, there, run };
  };

  it("lets the longest unused leave until it fits, and notes where they went", () => {
    const { repo, there, run } = setup({ a: 3, b: 9, c: 5, d: 2 });
    const res = run();
    expect(there()).toEqual(["a", "d"]);
    expect(res.removed.map((r) => r.path)).toEqual([".local/fill/b", ".local/fill/c"]);
    expect(res.project).toEqual({ bytes: 8 * 2 ** 30, budget: 10 * 2 ** 30 });
    const list = readFileSync(join(repo, ".local/saved-to-drive.tsv"), "utf8").trim().split("\n");
    expect(list.map((l) => l.split("\t")[3])).toEqual([
      "drive:repo/.local/fill/b",
      "drive:repo/.local/fill/c",
    ]);
  });

  it("only lists them in a dry run", () => {
    const { there, run } = setup({ a: 3, b: 9, c: 5, d: 2 });
    const res = run({ apply: false });
    expect(res.removed).toHaveLength(2);
    expect(res.project?.bytes).toBe(8 * 2 ** 30);
    expect(there()).toHaveLength(4);
  });

  it("keeps what was used in the last day, however far over it is", () => {
    const { there, run } = setup({ a: 0.5, b: 0.2, c: 0.9, d: 2 });
    const res = run();
    expect(there()).toEqual(["a", "b", "c"]);
    expect(res.project!.bytes).toBeGreaterThan(res.project!.budget);
  });

  it("passes over folders too small to matter", () => {
    const { there, run } = setup({ a: 3, b: 9, c: 5, d: 2 });
    run({ sizeOf: (abs) => (abs.includes("/fill/b") ? 2 ** 20 : there().length * 4 * 2 ** 30) });
    expect(there()).toContain("b");
  });

  it("keeps what the table says stays, until its day", () => {
    const rows = ["| `.local/fill/b` | stays |", "| `.local/fill/c` | stays until 2026-01-01 |"];
    const { there, run } = setup({ a: 3, b: 9, c: 5, d: 4 }, rows);
    run({ today: "2026-01-01" });
    expect(there()).toEqual(["b", "c"]);
    expect(setup({ b: 9, c: 5, d: 4 }, rows).run({ today: "2026-01-02" }).removed).toMatchObject([
      { path: ".local/fill/c" },
    ]);
  });

  it("keeps a folder whose record says keep, and one with a game ROM or a file link", () => {
    const { repo, there, run } = setup({ keep: 9, rom: 8, link: 7, plain: 6 });
    const at = (rel: string) => join(repo, ".local/fill", rel);
    writeFileSync(at("keep/asset.json"), JSON.stringify({ designation: "keep" }));
    writeFileSync(at("rom/GAME.NES"), "x");
    utimesSync(at("rom/GAME.NES"), 1, 1);
    symlinkSync(at("plain/data"), at("link/data2"));
    const res = run();
    expect(there()).toEqual(["keep", "rom", "link"]);
    expect(res.skipped.map((s) => s.reason)).toEqual([
      "its record says keep",
      "holds 1 game ROM(s), which never go to Drive",
      expect.stringContaining("1 file link(s) cannot be filed"),
    ]);
    expect(res.skipped.some((s) => s.failed)).toBe(false);
  });

  it("does nothing within the budget, without a budget, or with a table it cannot read", () => {
    const small = setup({ a: 9, b: 9 });
    expect(small.run().removed).toEqual([]);
    const bad = setup({ a: 9, b: 9, c: 9 }, ["| `.local/fill/a` | maybe |"]);
    expect(bad.run()).toMatchObject({ removed: [], skipped: [{ failed: true }] });
    expect(bad.there()).toHaveLength(3);
  });
});

describe("game ROMs", () => {
  it("keep an expired folder here, since they never go to Drive", () => {
    const repo = setupRepo();
    const dir = writePull(repo, ".local/work/old", "2026-12-06", "game.nes");
    const res = expireStorage(repo, { today: "2026-12-16", roots: [".local"], apply: true });
    expect(res.skipped).toMatchObject([
      { path: ".local/work/old", reason: expect.stringContaining("ROM") },
    ]);
    expect(existsSync(dir)).toBe(true);
  });

  it("go to the NAS when the repo names one, unless code reads the folder", () => {
    const sent: string[] = [];
    const expire = (readerOf: () => string | undefined) => {
      const repo = setupRepo();
      writePull(repo, ".local/work/old", "2026-12-06", "game.nes");
      return expireStorage(repo, {
        today: "2026-12-16",
        roots: [".local"],
        apply: true,
        saveTo: "drive:expired",
        saveRomsTo: "nas:expired",
        readerOf,
        lastWrite: () => 0,
        openPaths: () => "n/elsewhere\n",
        fetch: null,
        commands: {
          listFolder: () => "a\n",
          pack: () => undefined,
          listArchive: () => "a\n",
          upload: (_dir, remote) => void sent.push(remote),
          verify: () => undefined,
        },
      });
    };
    expect(expire(() => "src/play.ts").skipped).toMatchObject([
      { reason: expect.stringContaining("named by src/play.ts, and its 1 game ROM(s)") },
    ]);
    expect(expire(() => undefined).removed).toMatchObject([
      { path: ".local/work/old", deleted: true },
    ]);
    expect(sent).toEqual(["nas:expired/2026-12-16/work"]);
  });
});
