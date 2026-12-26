import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vite-plus/test";
import { trackedReader } from "../../src/storage/expire.ts";
import { tempDir } from "../temp.ts";

/** A repo with these files tracked. */
function repoOf(files: Record<string, string>): string {
  const repo = tempDir("repo-doctor-readers-");
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, rel)), { recursive: true });
    writeFileSync(join(repo, rel), text);
  }
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["add", "-A"], { cwd: repo });
  return repo;
}

it("a plain word is a reader's only beside its parent's name", () => {
  const repo = repoOf({
    "ci.sh": "cd root\n",
    "src/join.py": 'RUN = "guide-training"\nOUT = RUN + "/joined"\n',
    "src/other.py": "rows = joined\n",
    "src/golive.py": 'WORK = ".local/work/golive"\n',
    "docs/note.sh": "score-proof root\n",
  });
  expect(trackedReader(repo, ".local/work/score-proof/root")).toBeUndefined();
  expect(trackedReader(repo, ".local/work/guide-training/joined")).toBe("src/join.py");
  expect(trackedReader(repo, ".local/work/golive")).toBe("src/golive.py");
});

it("a name of its own counts anywhere", () => {
  const repo = repoOf({ "jobs/train.json": '{"in": "r7-train"}\n' });
  expect(trackedReader(repo, ".local/work/gpu-host/r7-train")).toBe("jobs/train.json");
});
