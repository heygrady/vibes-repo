import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkCommitted } from "../../src/rules/index.ts";
import { repo, VIBES_JSON } from "../fixtures.ts";
import { git } from "../links/hosts.ts";

const BIG = "a".repeat(1024 * 1024 + 1);

/** A git repo with `files` written and every one not in `.gitignore` added to the index. */
function tracked(files: Record<string, string | Buffer>, vibes = VIBES_JSON): string {
  const root = repo({ "vibes.json": vibes });
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  git(root, "init", "-q", "-b", "main");
  git(root, "add", ".");
  return root;
}

const keys = (root: string) => checkCommitted(root).map((f) => `${f.severity} ${f.rule} ${f.key}`);

describe("commit-size", () => {
  it("fails a tracked file over 1 MB, and not a lockfile or Yarn's release", () => {
    const root = tracked({
      "data/big.csv": BIG,
      "data/small.csv": "a,b\n",
      "yarn.lock": BIG,
      "packages/x/uv.lock": BIG,
      ".yarn/releases/yarn-4.cjs": BIG,
    });
    expect(keys(root)).toEqual(["error commit-size data/big.csv"]);
    expect(checkCommitted(root)[0]?.message).toContain("over the 1 MB limit");
  });

  it("takes the repo's exemptions and limit from vibes.json", () => {
    const files = { "tests/fixtures/scan.bin.txt": BIG, "data/big.csv": BIG };
    const config = (committed: object) => JSON.stringify({ ...JSON.parse(VIBES_JSON), committed });
    expect(keys(tracked(files, config({ exempt: ["tests/fixtures"] })))).toEqual([
      "error commit-size data/big.csv",
    ]);
    expect(keys(tracked(files, config({ maxMB: 2 })))).toEqual([]);
  });

  it("never counts an ignored file, and has nothing to say outside git", () => {
    const root = tracked({ ".gitignore": "/.local/\n", ".local/data/big.csv": BIG });
    expect(keys(root)).toEqual([]);
    expect(checkCommitted(repo({ "big.csv": BIG }))).toEqual([]);
  });
});

describe("devnotes-content and devnotes-layout", () => {
  it("fails an image or a binary under .devnotes, not a small text receipt", () => {
    const root = tracked({
      ".devnotes/reports/proofs/run.json": "{}\n",
      ".devnotes/projects/01-x/page.png": "not really a png",
      ".devnotes/projects/01-x/data.parquet": Buffer.from([80, 65, 82, 49, 0, 1]),
      ".devnotes/projects/01-x/score.py": "print(1)\n",
    });
    expect(keys(root)).toEqual([
      "error devnotes-content .devnotes/projects/01-x/data.parquet",
      "error devnotes-content .devnotes/projects/01-x/page.png",
    ]);
  });

  it("warns once per top-level entry outside the layout", () => {
    const root = tracked({
      ".devnotes/board.md": "",
      ".devnotes/scratch.md": "",
      ".devnotes/grady/a.md": "",
      ".devnotes/grady/b.md": "",
    });
    expect(keys(root)).toEqual([
      "warning devnotes-layout .devnotes/grady",
      "warning devnotes-layout .devnotes/scratch.md",
    ]);
  });
});
