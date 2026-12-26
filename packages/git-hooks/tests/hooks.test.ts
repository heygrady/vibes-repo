import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { loadConfig } from "../src/config.ts";
import { postCommit, preCommit, recordGates } from "../src/index.ts";
import { runGate } from "../src/gates.ts";
import { config, sh, stage, tempRepo } from "./fixtures.ts";
import { tempDir } from "./temp.ts";

describe("pre-commit and post-commit", () => {
  beforeEach(() => vi.stubEnv("CI", "true")); // the disk note depends on the machine: disk.test.ts
  afterEach(() => vi.unstubAllEnvs());

  it("commits the formatting after the commit, as style(<scope>): format", async () => {
    const root = tempRepo();
    stage(root, "a.txt", "x  y\n");
    await preCommit(root, config());
    sh(root, "commit", "-q", "-m", "feat: add a");
    const { lines } = await postCommit(root);
    expect(lines).toHaveLength(1);
    expect(sh(root, "log", "-1", "--format=%s")).toBe("style(repo): format");
    expect(sh(root, "log", "-1", "--format=%b")).toContain(
      "Committed-by: vibes-hooks (post-commit), format pass",
    );
    expect(readFileSync(join(root, "a.txt"), "utf8")).toBe("x y\n");
    expect(sh(root, "status", "--short")).toBe("");
  });

  it("leaves a staged file alone when it has other unstaged edits", async () => {
    const root = tempRepo();
    stage(root, "b.txt", "x  y\n");
    writeFileSync(join(root, "b.txt"), "x  y\nmore  work\n");
    const { lines } = await preCommit(root, config());
    expect(lines.some((l) => l.startsWith("formatted"))).toBe(false);
    expect(readFileSync(join(root, "b.txt"), "utf8")).toBe("x  y\nmore  work\n");
  });

  it("summarizes the gates quietly and reuses the result for the same tree", async () => {
    const root = tempRepo();
    stage(root, "c.txt", "c\n");
    const first = await preCommit(root, config());
    expect(first.lines).toEqual([
      expect.stringMatching(/^✓ check \d/),
      "  code rules: 0 error(s), 2 warning(s)",
      expect.stringMatching(/^✓ test \d/),
    ]);
    const again = await preCommit(root, config());
    expect(again.lines[0]).toBe("(same tree as the last check)");
  });

  it("runs the gates in the ci environment class (VIBES_ENV=ci)", async () => {
    const root = tempRepo();
    const result = await runGate(root, { name: "env", command: "echo $VIBES_ENV" }, 30);
    expect(result.output.trim()).toBe("ci");
  });

  it("skips the gates for docs-only commits", async () => {
    const root = tempRepo();
    stage(root, "notes.md", "# notes\n");
    expect((await preCommit(root, config())).lines).toEqual([]);
  });

  it("reports a failure without blocking, unless block is set", async () => {
    const root = tempRepo();
    stage(root, "d.txt", "d\n");
    const failing = config({
      gates: [{ name: "check", command: "echo 'error: bad thing'; exit 1" }],
    });
    const soft = await preCommit(root, failing);
    expect(soft.exitCode).toBe(0);
    expect(soft.lines).toEqual([expect.stringMatching(/^✗ check failed/), "  error: bad thing"]);
    stage(root, "e.txt", "e\n");
    expect((await preCommit(root, { ...failing, block: true })).exitCode).toBe(1);
  });

  it("stops a gate at the time budget", async () => {
    const root = tempRepo();
    stage(root, "f.txt", "f\n");
    const slow = config({
      timeoutSeconds: 0.2,
      gates: [{ name: "test", command: "sleep 20" }],
    });
    const { lines } = await preCommit(root, slow);
    expect(lines[0]).toMatch(/^✗ test: over the time budget/);
  });

  it("makes one commit for a feat commit, in a repo with the old .changeset/ opt-in too", async () => {
    const root = tempRepo();
    stage(root, ".changeset/config.json", "{}\n");
    sh(root, "commit", "-q", "-m", "chore: opt in to changesets");
    stage(root, "packages/web/package.json", '{ "name": "web", "version": "0.0.0" }\n');
    stage(root, "packages/web/a.txt", "x  y\n");
    await preCommit(root, config());
    sh(root, "commit", "-q", "-m", "feat(web): add a");
    const { lines } = await postCommit(root);
    expect(lines).toEqual([expect.stringMatching(/style\(web\): format/)]);
    expect(sh(root, "log", "--format=%s", "-2")).toBe("style(web): format\nfeat(web): add a");
    stage(root, "packages/web/b.txt", "b\n");
    await preCommit(root, config());
    sh(root, "commit", "-q", "-m", "feat(web): add b");
    expect((await postCommit(root)).lines).toEqual([]);
    expect(sh(root, "log", "-1", "--format=%s")).toBe("feat(web): add b");
    expect(sh(root, "status", "--short")).toBe("");
  });

  it("runs the gates once for a commit pass of many groups (vibes-flow commit --apply)", async () => {
    const root = tempRepo();
    stage(root, ".changeset/config.json", "{}\n");
    stage(root, "packages/web/package.json", '{ "name": "web", "version": "0.0.0" }\n');
    stage(root, "packages/api/package.json", '{ "name": "api", "version": "0.0.0" }\n');
    sh(root, "commit", "-q", "-m", "chore: init packages");
    const runs = join(tempDir("vibes-hooks-runs-"), "runs");
    writeFileSync(runs, "");
    const counting = config({
      gates: [{ name: "check", command: `printf x >> '${runs}'` }],
    });
    // The tree as the plan left it: every group's files changed at once.
    const groups = [["packages/web/a.txt"], ["packages/api/b.txt"], ["notes.txt"]];
    for (const [path] of groups) writeFileSync(join(root, path!), `${path}\n`);
    for (const paths of groups) {
      sh(root, "add", "--", ...paths);
      await preCommit(root, counting);
      sh(
        root,
        "commit",
        "-q",
        "-m",
        `feat(${paths[0]!.split("/")[1] ?? "repo"}): add`,
        "--",
        ...paths,
      );
      await postCommit(root);
    }
    expect(readFileSync(runs, "utf8")).toBe("x");
    expect(sh(root, "log", "--format=%s", "-3").split("\n")).toHaveLength(3);
  });

  it("reuses a gate result recorded for this tree (the commit plan's gates)", async () => {
    const root = tempRepo();
    writeFileSync(join(root, "g.txt"), "g\n");
    const cfg = config();
    expect(
      recordGates(root, cfg, [
        { command: cfg.gates[0]!.command, ok: true, output: "fine", seconds: 2 },
        { command: cfg.gates[1]!.command, ok: true, output: "3 passed", seconds: 3 },
      ]),
    ).toBe(true);
    sh(root, "add", "g.txt");
    const { lines } = await preCommit(root, cfg);
    expect(lines).toEqual(["(same tree as the last check)", "✓ check 2.0s", "✓ test 3.0s"]);
  });

  it("takes a full test run as the answer for a changed-only test gate on the same tree", async () => {
    const root = tempRepo();
    writeFileSync(join(root, "h.txt"), "h\n");
    const cfg = config({
      gates: [{ name: "test", command: "yarn test:changed", coveredBy: "yarn test" }],
    });
    expect(
      recordGates(root, cfg, [{ command: "yarn test", ok: true, output: "9 passed", seconds: 4 }]),
    ).toBe(true);
    sh(root, "add", "h.txt");
    expect((await preCommit(root, cfg)).lines).toEqual([
      "(same tree as the last check)",
      "✓ test 4.0s",
    ]);
  });

  it("records nothing unless every configured gate ran, so pre-commit runs them itself", () => {
    const root = tempRepo();
    const cfg = config();
    expect(
      recordGates(root, cfg, [
        { command: cfg.gates[0]!.command, ok: true, output: "", seconds: 1 },
      ]),
    ).toBe(false);
    expect(recordGates(root, config({ gates: [] }), [])).toBe(false);
    const ran = cfg.gates.map((g) => ({ command: g.command, ok: true, output: "", seconds: 11 }));
    expect(recordGates(root, cfg, ran)).toBe(false); // over the 10 s budget: the hook decides
  });
});

describe("the default gates", () => {
  const withScripts = (scripts: Record<string, string>) => {
    const root = tempDir("hooks-config-");
    writeFileSync(join(root, "package.json"), JSON.stringify({ scripts }));
    return loadConfig(root).gates;
  };

  it("runs only the tests the uncommitted work reaches when the repo has test:changed", () => {
    expect(withScripts({ check: "x", test: "x", "test:changed": "x" })).toEqual([
      { name: "check", command: "yarn check" },
      { name: "test", command: "yarn test:changed", coveredBy: "yarn test" },
    ]);
  });

  it("runs the whole fast tier when it does not", () => {
    expect(withScripts({ test: "x" })).toEqual([{ name: "test", command: "yarn test" }]);
  });
});
