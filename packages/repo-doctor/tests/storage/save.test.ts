import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { expireStorage, type ExpireOptions } from "../../src/storage/expire.ts";
import type { SaveCommands } from "../../src/storage/save.ts";
import { tempDir } from "../temp.ts";

const OLD = ".local/work/gpu-host/old-run";

function repoWithExpired(file = "model.safetensors"): string {
  const repo = tempDir("repo-doctor-save-");
  mkdirSync(join(repo, "docs"), { recursive: true });
  writeFileSync(
    join(repo, "docs/storage.md"),
    "| Path | Designation | Lease |\n| --- | --- | --- |\n| `.local/work/*` | scratch | 2026-12-22 |\n",
  );
  mkdirSync(join(repo, OLD), { recursive: true });
  writeFileSync(join(repo, OLD, file), "data");
  writeFileSync(
    join(repo, OLD, "asset.json"),
    JSON.stringify({
      designation: "scratch",
      lease: { who: "vibes-scheduler pull", why: "job output", until: "2026-12-06" },
    }),
  );
  return repo;
}

/** Commands that record their order and answer as told; nothing is run. */
function fake(calls: string[], over: Partial<SaveCommands> = {}): SaveCommands {
  return {
    listFolder: () => (calls.push("list folder"), "b\na\n"),
    pack: () => void calls.push("pack"),
    listArchive: () => (calls.push("list archive"), "a\nb\n"),
    upload: (_dir, remote) => void calls.push(`upload ${remote}`),
    verify: (_dir, remote) => void calls.push(`verify ${remote}`),
    ...over,
  };
}

function expire(repo: string, commands: SaveCommands, over: ExpireOptions = {}) {
  return expireStorage(repo, {
    today: "2026-12-16",
    roots: [".local"],
    apply: true,
    saveTo: "drive:expired",
    sizeOf: () => 1,
    readerOf: () => undefined,
    lastWrite: () => 0,
    openPaths: () => "n/elsewhere\n",
    fetch: null,
    commands,
    ...over,
  });
}

describe("expireStorage with saveTo", () => {
  it("deletes a folder, weights included, only after the saved copy is proven", () => {
    const repo = repoWithExpired();
    const calls: string[] = [];
    const res = expire(repo, fake(calls));
    const remote = "drive:expired/2026-12-16/work/gpu-host";
    expect(calls).toEqual([
      "list folder",
      "pack",
      "list archive",
      `upload ${remote}`,
      `verify ${remote}`,
      "list folder",
    ]);
    expect(res.removed).toMatchObject([{ deleted: true, savedTo: `${remote}/old-run.tar.zst` }]);
    expect(existsSync(join(repo, OLD))).toBe(false);
  });

  const lists = ["a\nb", "a\nchanged"];
  it.each<[string, Partial<SaveCommands>, string]>([
    ["the archive differs", { listArchive: () => "a" }, "does not match"],
    [
      "the upload cannot be verified",
      {
        verify: () => {
          throw new Error("1 differences found");
        },
      },
      "1 differences found",
    ],
    ["the folder changes meanwhile", { listFolder: () => lists.shift() ?? "" }, "changed while"],
  ])("keeps the folder and reports a failure when %s", (_name, over, why) => {
    const repo = repoWithExpired();
    const res = expire(repo, fake([], over));
    expect(res.removed).toEqual([]);
    expect(res.skipped).toMatchObject([{ path: OLD, failed: true }]);
    expect(res.skipped[0]?.reason).toContain(why);
    expect(existsSync(join(repo, OLD))).toBe(true);
  });

  it("keeps a folder written in the last two days", () => {
    const repo = repoWithExpired();
    const res = expire(repo, fake([]), { lastWrite: undefined }); // the real one: written just now
    expect(res.skipped).toEqual([{ path: OLD, reason: "written in the last two days" }]);
    expect(existsSync(join(repo, OLD))).toBe(true);
  });

  it("keeps a folder that tracked code still names, and saves nothing in a dry run", () => {
    const repo = repoWithExpired();
    const calls: string[] = [];
    const named = expire(repo, fake(calls), { readerOf: () => "jobs/infer.json" });
    expect(named.skipped).toMatchObject([{ path: OLD, reader: "jobs/infer.json", bytes: 1 }]);
    expect(expire(repo, fake(calls), { apply: false }).removed).toMatchObject([{ deleted: false }]);
    expect(calls).toEqual([]);
    expect(existsSync(dirname(join(repo, OLD)))).toBe(true);
  });
});
