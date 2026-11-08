import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import manifest from "../package.json" with { type: "json" };
import { main } from "../src/cli.ts";
import { tempRepo } from "./fixtures.ts";

const BIN = join(import.meta.dirname, "../src/cli.ts");

/** Run the CLI in-process and keep what it printed. */
async function run(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void err.push(a.join(" ")));
  const code = await main(argv);
  return { code, out: out.join("\n"), err: err.join("\n") };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("vibes-hooks", () => {
  it("lists its commands with --help and exits 0", async () => {
    const { code, out } = await run("--help");
    expect(code).toBe(0);
    for (const name of ["install", "pre-commit", "post-commit", "pre-push"])
      expect(out).toContain(name);
  });

  it("prints the package version with --version", async () => {
    expect(await run("--version")).toMatchObject({ code: 0, out: manifest.version });
  });

  it("exits 2 with a message on stderr for usage errors", async () => {
    for (const argv of [
      [],
      ["nope"],
      ["pre-commit", "--bogus"],
      ["install", "extra"],
      ["install", "--runner", "npm"],
    ]) {
      const { code, out, err } = await run(...argv);
      expect({ argv, code }).toEqual({ argv, code: 2 });
      expect(err).toMatch(/^vibes-hooks: /);
      expect(out).toBe("");
    }
  });

  it("installs the hooks when run as a program in a repo", () => {
    const root = tempRepo();
    const done = spawnSync(process.execPath, [BIN, "install"], { cwd: root, encoding: "utf8" });
    expect(done.status).toBe(0);
    expect(done.stderr).toContain("vibes-hooks: hooks installed");
    expect(existsSync(join(root, ".githooks/pre-commit"))).toBe(true);
    expect(execFileSync("git", ["config", "core.hooksPath"], { cwd: root, encoding: "utf8" })).toBe(
      ".githooks\n",
    );
  });

  it("--runner node writes hooks that call this cli.ts through Node, and they run without Yarn", () => {
    const root = tempRepo();
    const done = spawnSync(process.execPath, [BIN, "install", "--runner", "node"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(done.status).toBe(0);
    const script = readFileSync(join(root, ".githooks/post-commit"), "utf8");
    expect(script).toMatch(/^exec node ".*packages\/git-hooks\/src\/cli\.ts" post-commit$/m);
    const hook = spawnSync("sh", [".githooks/post-commit"], { cwd: root, encoding: "utf8" });
    expect({ status: hook.status, stderr: hook.stderr }).toEqual({ status: 0, stderr: "" });
  });
});
