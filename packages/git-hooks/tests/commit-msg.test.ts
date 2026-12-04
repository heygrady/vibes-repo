import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { commitMsg } from "../src/commit-msg.ts";
import { loadConfig } from "../src/config.ts";
import { install } from "../src/install.ts";
import { sh, tempRepo } from "./fixtures.ts";

const BIN = join(import.meta.dirname, "../src/cli.ts");

describe("commitMsg (the built-in check)", () => {
  it("passes a conventional header and the messages git writes itself", () => {
    for (const text of [
      "feat(flow): add the thing\n\nbody\n",
      "fix: a bug\n# Please enter the commit message\n",
      "Merge branch 'main' into feat/x\n",
      'Revert "feat: x"\n',
      "fixup! feat: x\n",
    ])
      expect({ text, ...commitMsg(text) }).toEqual({ text, lines: [], exitCode: 0 });
  });

  it("refuses a header that is not conventional, an unknown type, or one over 72 characters", () => {
    expect(commitMsg("Fixed stuff\n").lines[0]).toContain("not a conventional header");
    expect(commitMsg("wip\n").exitCode).toBe(1);
    expect(commitMsg("feat:no-space\n").lines[0]).toContain("one space after the colon");
    expect(commitMsg("FEAT: shout\n").lines[0]).toContain("the type is lowercase");
    expect(commitMsg("feature(x): add\n").lines[0]).toContain('unknown type "feature"');
    const long = `feat(a): ${"x".repeat(70)}`;
    expect(commitMsg(`${long}\n`)).toEqual({
      lines: [`refused: "${long}" is 79 characters; a conventional header is at most 72`],
      exitCode: 1,
    });
    expect(commitMsg("\n# only comments\n").lines[0]).toContain("empty");
  });
});

describe("the hook", () => {
  it('is on by default; "commitMsg": false installs none', () => {
    const root = tempRepo();
    expect(loadConfig(root).commitMsg).toBe(true);
    writeFileSync(join(root, "vibes-hooks.json"), JSON.stringify({ commitMsg: false }));
    install(root);
    expect(existsSync(join(root, ".githooks/commit-msg"))).toBe(false);
  });

  it("blocks a bad message through git, and passes git's own merge and revert", () => {
    const root = tempRepo();
    writeFileSync(join(root, "vibes-hooks.json"), JSON.stringify({ gates: [] }));
    install(root, `node "${BIN}"`);
    expect(readFileSync(join(root, ".githooks/commit-msg"), "utf8")).toContain("commit-msg");
    writeFileSync(join(root, "a.txt"), "a");
    sh(root, "add", "a.txt");
    const commit = (m: string) =>
      spawnSync("git", ["commit", "-q", "-m", m], { cwd: root, encoding: "utf8" });
    const bad = commit("Added a");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("not a conventional header");
    expect(commit("feat:no-space").status).toBe(1);
    expect(commit("wip").status).toBe(1);
    expect(commit("feat: add a").status).toBe(0);
    const added = sh(root, "rev-parse", "HEAD");
    const revert = spawnSync("git", ["revert", "--no-edit", added], {
      cwd: root,
      encoding: "utf8",
    });
    expect(revert.status).toBe(0);
    expect(sh(root, "log", "-1", "--format=%s")).toBe('Revert "feat: add a"');
    sh(root, "branch", "side", "HEAD~1");
    sh(root, "switch", "-q", "side");
    writeFileSync(join(root, "b.txt"), "b");
    sh(root, "add", "b.txt");
    expect(commit("fix: add b").status).toBe(0);
    sh(root, "switch", "-q", "main");
    const merge = spawnSync("git", ["merge", "--no-ff", "--no-edit", "side"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(merge.status).toBe(0);
    expect(sh(root, "log", "-1", "--format=%s")).toBe("Merge branch 'side'");
  });

  it("runs the repo's own command instead when commitMsg names one", () => {
    const root = tempRepo();
    writeFileSync(join(root, "lint.mjs"), `process.exit(process.argv[2] ? 3 : 0);\n`);
    const config = { commitMsg: { command: "node lint.mjs" }, gates: [] };
    writeFileSync(join(root, "vibes-hooks.json"), JSON.stringify(config));
    const file = join(root, "MSG");
    writeFileSync(file, "feat: fine\n");
    const run = spawnSync(process.execPath, [BIN, "commit-msg", file], {
      cwd: root,
      encoding: "utf8",
    });
    expect(run.status).toBe(3);
  });
});
