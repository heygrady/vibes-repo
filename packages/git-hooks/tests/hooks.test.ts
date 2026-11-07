import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { postCommit, preCommit } from "../src/index.ts";
import { runGate } from "../src/gates.ts";
import { config, sh, stage, tempRepo } from "./fixtures.ts";

describe("pre-commit and post-commit", () => {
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
    const result = await runGate(
      root,
      { name: "env", command: `node -e "console.log(process.env.VIBES_ENV)"` },
      30,
    );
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
      gates: [
        { name: "check", command: `node -e "console.log('error: bad thing'); process.exit(1)"` },
      ],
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
      timeoutSeconds: 1,
      gates: [{ name: "test", command: `node -e "setTimeout(() => {}, 20000)"` }],
    });
    const { lines } = await preCommit(root, slow);
    expect(lines[0]).toMatch(/^✗ test: over the time budget/);
  });

  it("runs the changeset pass after the format commits when the repo has .changeset/", async () => {
    const root = tempRepo();
    stage(root, ".changeset/config.json", "{}\n");
    sh(root, "commit", "-q", "-m", "chore: opt in to changesets");
    stage(root, "packages/web/package.json", '{ "name": "web", "version": "0.0.0" }\n');
    stage(root, "packages/web/a.txt", "x  y\n");
    await preCommit(root, config());
    sh(root, "commit", "-q", "-m", "feat(web): add a");
    const { lines } = await postCommit(root);
    expect(lines).toEqual([
      expect.stringMatching(/style\(web\): format/),
      expect.stringMatching(/chore\(web\): update changeset/),
    ]);
    expect(sh(root, "log", "--format=%s", "-3")).toBe(
      "chore(web): update changeset\nstyle(web): format\nfeat(web): add a",
    );
  });
});
