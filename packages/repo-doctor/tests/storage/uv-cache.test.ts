import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vite-plus/test";
import { uvCacheFindings } from "../../src/storage/uv-cache.ts";
import { tempDir } from "../temp.ts";

function repoOf(files: Record<string, string>): string {
  const repo = tempDir("repo-doctor-uv-cache-");
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, rel)), { recursive: true });
    writeFileSync(join(repo, rel), text);
  }
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["add", "-A"], { cwd: repo });
  return repo;
}
const TAG = "Signature: 8a477f597d28d172789f06886806bc55\n";
const found = (repo: string) => uvCacheFindings(repo, () => 2 ** 30);

it("names a uv cache inside the project and the setting that makes it", () => {
  const repo = repoOf({
    ".local/cache/uv/CACHEDIR.TAG": TAG,
    "hosts.json": '{ "uv_cache_dir": "/me/project/.local/cache/uv" }\n',
    "jobs/setup.sh": "export UV_CACHE_DIR=/workspace/uv-cache\n",
    "README.md": "UV_CACHE_DIR was .local/cache/uv\n",
  });
  expect(found(repo)).toMatchObject([
    {
      rule: "storage-second-uv-cache",
      severity: "warning",
      path: ".local/cache/uv",
      message: expect.stringContaining("take the setting out of hosts.json, then delete"),
    },
  ]);
});

it("says so when nothing tracked sets it, and nothing when there is none", () => {
  const left = repoOf({ ".local/cache/uv/CACHEDIR.TAG": TAG });
  expect(found(left)[0]?.message).toContain("nothing tracked sets it");
  expect(found(repoOf({ "setup.sh": "export UV_CACHE_DIR=/workspace/uv-cache\n" }))).toEqual([]);
});
