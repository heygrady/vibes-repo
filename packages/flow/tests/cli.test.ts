import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import manifest from "../package.json" with { type: "json" };
import { main } from "../src/cli.ts";
import { tempRepo } from "./fixtures.ts";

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

describe("the command line", () => {
  it("lists its commands with --help", async () => {
    const { code, out } = await run("--help");
    expect(code).toBe(0);
    expect(out).toContain("status");
  });

  it("prints the package version with --version", async () => {
    expect(await run("--version")).toMatchObject({ code: 0, out: manifest.version });
  });

  it("exits 2 with a message on stderr for an unknown flag, command or extra argument", async () => {
    const { code, err } = await run("status", "--bogus");
    expect(code).toBe(2);
    expect(err).toContain("Unknown option: --bogus");
    expect((await run("nope")).code).toBe(2);
    expect((await run("status", "extra")).code).toBe(2);
    expect((await run()).code).toBe(2);
  });

  it("prints the status report as JSON with --json, from inside a repo", async () => {
    // A temp repo on main: no PR question, so no gh and no network.
    const here = process.cwd();
    process.chdir(tempRepo().root);
    try {
      const { code, out } = await run("status", "--json");
      expect(code).toBe(0);
      expect(JSON.parse(out)).toMatchObject({ branch: "main", pr: { state: "none" } });
    } finally {
      process.chdir(here);
    }
  });

  it("exits 1 outside a git repository", async () => {
    const here = process.cwd();
    process.chdir(mkdtempSync(join(tmpdir(), "vibes-flow-none-")));
    try {
      const { code, err } = await run("status");
      expect(code).toBe(1);
      expect(err).toContain("not in a git repository");
    } finally {
      process.chdir(here);
    }
  });
});
