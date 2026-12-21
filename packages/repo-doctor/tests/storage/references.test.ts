import {
  existsSync,
  mkdirSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkStorage } from "../../src/storage/check.ts";
import { expireStorage } from "../../src/storage/expire.ts";
import { tempDir } from "../temp.ts";

const RUN = ".local/work/gpu-host/run";
const OPTS = { today: "2026-12-16", roots: [".local"], sizeOf: () => 1024 };

function write(repo: string, rel: string, text: string): void {
  mkdirSync(dirname(join(repo, rel)), { recursive: true });
  writeFileSync(join(repo, rel), text);
}

/** A repo with one expired scratch folder, and `.archive` as a symlink to another folder. */
function setupRepo(): string {
  const repo = tempDir("repo-doctor-refs-");
  write(
    repo,
    "docs/storage.md",
    "| Path | Designation |\n| --- | --- |\n| `.local/work/*` | family |\n| `.local/work/gpu-host/*` | family |\n",
  );
  symlinkSync(tempDir("repo-doctor-archive-"), join(repo, ".archive"));
  write(repo, `${RUN}/layer/part.json`, "{}");
  write(
    repo,
    `${RUN}/asset.json`,
    JSON.stringify({ designation: "scratch", lease: { until: "2026-12-06" } }),
  );
  return repo;
}

function register(repo: string, entry: object, extra: object = {}): void {
  write(
    repo,
    ".archive/models/demo/registry.json",
    JSON.stringify({ model: "demo", versions: [{ version: "v3", ...entry }], ...extra }),
  );
}

const expiry = (repo: string): string =>
  checkStorage(repo, OPTS).findings.find(
    (f) => f.rule === "storage-lease-expired" && f.path === RUN,
  )!.message;

function expectRefused(repo: string, by: string): void {
  expect(expiry(repo)).toContain(`referenced by ${by}`);
  expect(expiry(repo)).not.toContain("is deletable");
  const report = expireStorage(repo, { ...OPTS, apply: true, includeWeights: true });
  expect(report.removed).toEqual([]);
  expect(report.skipped.find((s) => s.path === RUN)?.reason).toContain(by);
  expect(existsSync(join(repo, RUN))).toBe(true);
}

describe("folders a model registry references", () => {
  it.each([
    ["the folder", { weights: RUN }],
    ["a file inside it, nested", { layers: { a: [{ path: `${RUN}/layer/part.json` }] } }],
    ["a path used as a key", { inputs: { [`${RUN}/layer`]: 1 } }],
    ["a path inside prose", { note: `scored from ${RUN}/layer/part.json: see the eval.` }],
    ["a glob under it", { parts: `${RUN}/layer/*.json` }],
    ["a path not yet written", { eval: `${RUN}/gone/metrics.json` }],
  ])("are refused: %s", (_name, entry) => {
    const repo = setupRepo();
    register(repo, entry);
    expectRefused(repo, "demo v3");
  });

  it("are refused for an absolute path and for the target of the .local symlink", () => {
    const repo = setupRepo();
    register(repo, { weights: join(repo, RUN) });
    expectRefused(repo, "demo v3");
    register(repo, { weights: join(realpathSync(repo), RUN) });
    expectRefused(repo, "demo v3");
  });

  it("are refused for a path through the .archive symlink that leads back into .local", () => {
    const repo = setupRepo();
    symlinkSync(join(repo, RUN), join(repo, ".archive/linked"));
    register(repo, { weights: ".archive/linked/layer" });
    expectRefused(repo, "demo v3");
    register(repo, { weights: "linked/layer" }); // relative to the archive root
    expectRefused(repo, "demo v3");
  });

  it("are refused for a reference outside the version entries", () => {
    const repo = setupRepo();
    register(repo, {}, { components: { ranker: { dir: RUN } } });
    expectRefused(repo, "demo components");
  });

  it("are refused while a registry is malformed, and it is reported", () => {
    const repo = setupRepo();
    mkdirSync(join(repo, ".archive/models/demo/v3"), { recursive: true });
    write(repo, ".archive/models/demo/registry.json", "{ not json");
    const bad = checkStorage(repo, OPTS).findings.find((f) => f.rule === "storage-bad-record");
    expect(bad?.path).toBe(".archive/models/demo/registry.json");
    expect(expiry(repo)).toContain("NOT deletable");
    const report = expireStorage(repo, { ...OPTS, apply: true });
    expect(report.removed).toEqual([]);
    expect(report.skipped[0]?.reason).toContain("registry");
  });

  it("are not held by a model folder that has no registry: it references nothing", () => {
    const repo = setupRepo();
    mkdirSync(join(repo, ".archive/models/old-project/v3"), { recursive: true });
    expect(expiry(repo)).toContain("is deletable");
    expect(checkStorage(repo, OPTS).findings.some((f) => f.rule === "storage-bad-record")).toBe(
      false,
    );
  });

  it("are refused while the archive is not mounted", () => {
    const repo = setupRepo();
    unlinkSync(join(repo, ".archive"));
    symlinkSync(join(repo, "no-such-drive"), join(repo, ".archive"));
    expect(expiry(repo)).toContain("NOT deletable");
    expect(expireStorage(repo, { ...OPTS, apply: true }).removed).toEqual([]);
  });

  it("leave an unreferenced expired folder deletable", () => {
    const repo = setupRepo();
    register(repo, { weights: ".archive/models/demo/v3", note: "start/end of .local/ files" });
    expect(expiry(repo)).toContain("is deletable");
    const report = expireStorage(repo, { ...OPTS, apply: true });
    expect(report.removed.map((r) => r.path)).toEqual([RUN]);
    expect(existsSync(join(repo, RUN))).toBe(false);
  });

  it.each([".npz", ".parquet", ".joblib", ".pkl"])("count %s as weights", (ext) => {
    const repo = setupRepo();
    write(repo, `${RUN}/model${ext}`, "x");
    expect(expireStorage(repo, { ...OPTS, apply: true }).skipped[0]?.reason).toContain("weights");
  });
});
