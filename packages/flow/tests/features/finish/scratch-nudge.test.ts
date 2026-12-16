import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { expiredScratchNudge } from "../../../src/features/finish/scratch-nudge.ts";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function makeRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "flow-scratch-nudge-"));
  dirs.push(root);
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(
    join(root, "docs/storage.md"),
    "| Path | Designation | Lease |\n| --- | --- | --- |\n| `.local/work/*` | scratch | 2026-12-22 |\n",
  );
  const runDir = join(root, ".local/work/gpu-host/old-run");
  mkdirSync(runDir, { recursive: true });
  writeFileSync(join(runDir, "metrics.json"), "{}");
  writeFileSync(
    join(runDir, "asset.json"),
    JSON.stringify({
      designation: "scratch",
      lease: { who: "vibes-scheduler pull", why: "job output", until: "2026-12-06" },
    }),
  );
  return root;
}

describe("expiredScratchNudge", () => {
  it("returns null when expired scratch is below threshold", () => {
    const root = makeRepo();
    const got = expiredScratchNudge(root, {
      today: "2026-12-16",
      sizeOf: () => 256 * 2 ** 20,
    });
    expect(got).toBeNull();
  });

  it("returns an actionable nudge when expired scratch reaches threshold", () => {
    const root = makeRepo();
    const got = expiredScratchNudge(root, {
      today: "2026-12-16",
      sizeOf: () => 2 * 2 ** 30,
    });
    expect(got).toContain("1 expired scratch folder(s) (2.0 GiB)");
    expect(got).toContain("yarn repo-doctor storage --expire --apply");
  });
});
