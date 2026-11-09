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
    expect(commitMsg("feature(x): add\n").lines[0]).toContain('unknown type "feature"');
    const long = `feat(a): ${"x".repeat(70)}`;
    expect(commitMsg(`${long}\n`)).toEqual({
      lines: [`refused: the header is 79 characters; at most 72 ("${long}")`],
      exitCode: 1,
    });
    expect(commitMsg("\n# only comments\n").lines[0]).toContain("empty");
  });
});

describe("the opt-in", () => {
  it("is off by default, and install writes no commit-msg hook", () => {
    const root = tempRepo();
    expect(loadConfig(root).commitMsg).toBe(false);
    install(root);
    expect(existsSync(join(root, ".githooks/commit-msg"))).toBe(false);
  });

  it('installs the hook when vibes-hooks.json says "commitMsg": true, and it blocks a bad message', () => {
    const root = tempRepo();
    writeFileSync(join(root, "vibes-hooks.json"), JSON.stringify({ commitMsg: true, gates: [] }));
    install(root, `node "${BIN}"`);
    expect(readFileSync(join(root, ".githooks/commit-msg"), "utf8")).toContain("commit-msg");
    writeFileSync(join(root, "a.txt"), "a");
    sh(root, "add", "a.txt");
    const commit = (m: string) =>
      spawnSync("git", ["commit", "-q", "-m", m], { cwd: root, encoding: "utf8" });
    const bad = commit("Added a");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("not a conventional header");
    expect(commit("feat: add a").status).toBe(0);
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
