import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

  it("refuses a header that is not conventional, an unknown type, or one over 100 characters", () => {
    expect(commitMsg("Fixed stuff\n").lines[0]).toContain("not a conventional header");
    expect(commitMsg("wip\n").exitCode).toBe(1);
    expect(commitMsg("feat:no-space\n").lines[0]).toContain("one space after the colon");
    expect(commitMsg("FEAT: shout\n").lines[0]).toContain("the type is lowercase");
    expect(commitMsg("feature(x): add\n").lines[0]).toContain('unknown type "feature"');
    const long = `feat(a): ${"x".repeat(98)}`;
    expect(commitMsg(`${long}\n`)).toEqual({
      lines: [`refused: "${long}" is 107 characters; a conventional header is at most 100`],
      exitCode: 1,
    });
    expect(commitMsg("\n# only comments\n").lines[0]).toContain("empty");
  });
});

describe("commitMsg scopes (the repo's own, like commitlint's scope-enum)", () => {
  function repoWith(hooks: unknown): string {
    const root = tempRepo();
    mkdirSync(join(root, "packages/web"), { recursive: true });
    writeFileSync(join(root, "packages/web/package.json"), `{"name":"@d/web","version":"0.0.0"}`);
    writeFileSync(join(root, "vibes-hooks.json"), JSON.stringify(hooks));
    return root;
  }

  it("passes workspace folders, the repo-wide scopes, no scope and a list", () => {
    const root = repoWith({});
    for (const m of [
      "feat(web): x",
      "style(repo): format",
      "chore(version): web@0.1.0",
      "docs(devnotes): log",
      "fix(web,docs): x",
      "feat: x",
    ])
      expect({ m, ...commitMsg(m, root) }).toEqual({ m, lines: [], exitCode: 0 });
  });

  it("refuses a scope the repo does not have, naming it and the nearest", () => {
    const out = commitMsg("feat(wbe): x", repoWith({}));
    expect(out.exitCode).toBe(1);
    expect(out.lines[0]).toContain('unknown scope "wbe"');
    expect(out.lines[0]).toContain('did you mean "web"');
  });

  it("takes extras from commitMsg.scopes.extra and turns off with scopes: false", () => {
    const extra = repoWith({ commitMsg: { scopes: { extra: ["brand"] } } });
    expect(commitMsg("feat(brand): x", extra).exitCode).toBe(0);
    expect(commitMsg("feat(other): x", extra).exitCode).toBe(1);
    const off = repoWith({ commitMsg: { scopes: false } });
    expect(commitMsg("feat(other): x", off).exitCode).toBe(0);
    expect(commitMsg("wip", off).exitCode).toBe(1);
  });

  it("blocks through git", () => {
    const root = repoWith({ gates: [] });
    install(root, `node "${BIN}"`);
    writeFileSync(join(root, "a.txt"), "a");
    sh(root, "add", "a.txt");
    const commit = (m: string) =>
      spawnSync("git", ["commit", "-q", "-m", m], { cwd: root, encoding: "utf8" });
    const bad = commit("feat(nope): x");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('unknown scope "nope"');
    expect(commit("feat(web): x").status).toBe(0);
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
