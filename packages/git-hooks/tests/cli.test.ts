import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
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
    for (const name of ["install", "pre-commit", "post-commit"]) expect(out).toContain(name);
  });

  it("prints the package version with --version", async () => {
    expect(await run("--version")).toMatchObject({ code: 0, out: manifest.version });
  });

  it("exits 2 with a message on stderr for usage errors", async () => {
    for (const argv of [[], ["nope"], ["pre-commit", "--bogus"], ["install", "extra"]]) {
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
});
