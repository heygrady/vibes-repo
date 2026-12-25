import { existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { worktreeLines, worktrees, type WorktreeOptions } from "../../src/storage/worktrees.ts";
import { tempDir } from "../temp.ts";

interface Tree {
  readonly name: string;
  /** `git status --porcelain -z --ignored` entries. */
  readonly status?: readonly string[];
  readonly files?: readonly string[];
  readonly locked?: boolean;
  readonly detached?: boolean;
  readonly commits?: number;
}

function setup(trees: readonly Tree[]) {
  const repo = realpathSync(tempDir("repo-doctor-worktrees-"));
  const at = (name: string) => join(repo, "trees", name);
  for (const tree of trees)
    for (const file of ["pyproject.toml", ...(tree.files ?? [])]) {
      mkdirSync(dirname(join(at(tree.name), file)), { recursive: true });
      writeFileSync(join(at(tree.name), file), 'cache-dir = ".local/cache/uv"\n');
    }
  const list = [`worktree ${repo}\nHEAD 0\nbranch refs/heads/main`].concat(
    trees.map((t) =>
      [
        `worktree ${at(t.name)}`,
        "HEAD 1",
        t.detached ? "detached" : `branch refs/heads/${t.name}`,
        ...(t.locked ? ["locked"] : []),
      ].join("\n"),
    ),
  );
  const removed: string[] = [];
  const options: WorktreeOptions = {
    git: (cwd, args) => {
      const tree = trees.find((t) => at(t.name) === cwd);
      const ok = (out: string) => ({ status: 0, out });
      if (args[0] === "worktree" && args[1] === "list") return ok(`${list.join("\n\n")}\n`);
      if (args[0] === "worktree") return (removed.push(args.join(" ")), ok(""));
      if (args[0] === "status") return ok((tree?.status ?? []).map((e) => `${e}\0`).join(""));
      if (args[0] === "rev-list") return ok(`${tree?.commits ?? 0}\n`);
      return ok("2026-12-01\n");
    },
    openPaths: () => "n/elsewhere\n",
    lastWrite: () => 0,
    sizeOf: () => 2 ** 30,
    now: 10 * 24 * 60 * 60 * 1000,
  };
  return { repo, at, removed, options };
}

describe("worktrees", () => {
  it("removes an idle, clean one without --force and says what its branch alone holds", () => {
    const { repo, at, removed, options } = setup([
      {
        name: "idle",
        commits: 2,
        status: ["!! .venv/", "!! .local/", "!! .archive"],
        files: [".venv/bin/python", ".local/cache/uv/a"],
      },
    ]);
    symlinkSync("/nowhere", join(at("idle"), ".archive"));
    const dry = worktrees(repo, options);
    expect(dry).toMatchObject([{ action: "remove", done: false, onlyHere: 2 }]);
    expect(removed).toEqual([]);
    const done = worktrees(repo, { ...options, apply: true });
    expect(removed).toEqual([`worktree remove ${at("idle")}`]);
    expect(worktreeLines(done, true)[0]).toContain("2 commit(s) on no other branch");
  });

  it("keeps one whose `.local/build` may be data, though a `build` elsewhere rebuilds", () => {
    const { repo, options } = setup([
      { name: "rom", status: ["!! .local/"], files: [".local/build/TSB.nes"] },
      { name: "app", status: ["!! apps/a/build/"], files: ["apps/a/build/index.js"] },
    ]);
    expect(worktrees(repo, options)).toMatchObject([
      { action: "keep", why: "ignored files may be nowhere else: .local/build/TSB.nes" },
      { action: "remove" },
    ]);
  });

  it("drops only what rebuilds from an idle one that is dirty or holds ignored files", () => {
    const files = [".venv/x", "apps/a/node_modules/y", ".local/cache/uv/z", ".local/work/out"];
    const ignored = ["!! .venv/", "!! apps/a/node_modules/", "!! .local/"];
    const { repo, at, removed, options } = setup([
      { name: "dirty", status: ["?? new.ts", ...ignored], files },
      { name: "data", status: ignored, files },
    ]);
    const got = worktrees(repo, { ...options, apply: true });
    const trim = [".local/cache/uv", ".venv", "apps/a/node_modules"];
    expect(got).toMatchObject([
      { action: "trim", trim, why: "1 uncommitted or untracked" },
      { action: "trim", trim, why: "ignored files may be nowhere else: .local/work/out" },
    ]);
    expect(removed).toEqual([]);
    expect(existsSync(join(at("dirty"), ".venv"))).toBe(false);
    expect(existsSync(join(at("data"), ".local/work/out"))).toBe(true);
  });

  it("leaves one that is locked, in use, fresh or detached with its own commits", () => {
    const status = ["!! .venv/"];
    const files = [".venv/x"];
    const { repo, at, removed, options } = setup([
      { name: "locked", locked: true, status, files },
      { name: "open", status, files },
      { name: "fresh", status, files },
      { name: "loose", detached: true, commits: 1 },
    ]);
    const got = worktrees(repo, {
      ...options,
      apply: true,
      openPaths: () => `n${at("open")}/file\n`,
      lastWrite: (abs) => (abs === at("fresh") ? (options.now ?? 0) : 0),
    });
    expect(got.map((t) => t.action)).toEqual(["keep", "keep", "keep", "keep"]);
    expect(removed).toEqual([]);
    for (const name of ["locked", "open", "fresh"])
      expect(existsSync(join(at(name), ".venv/x"))).toBe(true);
    const blind = worktrees(repo, { ...options, openPaths: () => "" });
    expect(blind.every((t) => t.action === "keep")).toBe(true);
  });
});
