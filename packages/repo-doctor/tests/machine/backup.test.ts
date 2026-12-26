import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { backupAll, backupLines, projectsFolder, projectsUnder } from "../../src/machine/backup.ts";
import type { BackupRunner } from "../../src/storage/backup-scope.ts";
import { tempDir } from "../temp.ts";

function home(...files: string[]): string {
  const dir = tempDir("machine-backup-");
  for (const f of files) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), f.endsWith("package.json") ? "{}" : "x");
  }
  return dir;
}

/** A fake tmutil that refuses the paths `no` matches. */
function fake(no = /^$/u): BackupRunner {
  const out = new Set<string>();
  return {
    available: true,
    excluded: (paths) => new Set(paths.filter((p) => out.has(p))),
    exclude: (paths) => paths.filter((p) => !no.test(p)).forEach((p) => out.add(p)),
  };
}

describe("Time Machine for the whole machine", () => {
  it("finds projects beside each other, in a folder of projects, and in agent worktrees", () => {
    const dir = home(
      "projects/a/package.json",
      "projects/a/packages/inside/package.json",
      "projects/a/.claude/worktrees/w/package.json",
      "projects/_fun/b/pyproject.toml",
      "projects/notes/readme.txt",
    );
    const top = projectsFolder(dir, join(dir, "projects/_fun/b"))!;
    expect(projectsUnder(top).map((p) => p.slice(top.length + 1))).toEqual([
      "_fun/b",
      "a",
      "a/.claude/worktrees/w",
    ]);
    expect(projectsFolder(dir, "/elsewhere")).toBeUndefined();
  });

  it("excludes the shared caches and every project's installs, once", () => {
    const dir = home(".cache/uv/x", "projects/a/package.json", "projects/a/node_modules/x");
    const runner = fake();
    const options = { top: join(dir, "projects"), apply: true };
    const got = backupAll(dir, runner, options);
    expect(got.added).toEqual([join(dir, ".cache"), join(dir, "projects/a/node_modules")]);
    expect(backupLines(got, dir, true)).toEqual([
      "out of Time Machine now: ~/.cache",
      "out of Time Machine now: ~/projects/a: node_modules",
      "Time Machine: 2 rebuildable folders in 1 projects and the shared caches; 2 newly excluded",
    ]);
    expect(backupAll(dir, runner, options)).toMatchObject({ added: [], scope: 2, problems: [] });
  });

  it("only says what it would do without apply, and names what tmutil did not take", () => {
    const dir = home(".cache/x", "projects/a/package.json", "projects/a/.venv/x");
    const options = { top: join(dir, "projects") };
    const runner = fake(/venv/u);
    expect(backupAll(dir, runner, options).added).toHaveLength(2);
    expect(backupAll(dir, runner, options).added).toHaveLength(2); // nothing was changed
    const got = backupAll(dir, runner, { ...options, apply: true });
    expect(got.added).toEqual([join(dir, ".cache")]);
    expect(got.problems).toEqual([`${join(dir, "projects/a/.venv")}: still backed up`]);
  });
});
