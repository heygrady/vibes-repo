import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import manifest from "../package.json" with { type: "json" };
import { main } from "../src/cli.ts";
import { tempRepo } from "./fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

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

  it("exits 2 for a bad branch name or a missing snag, and 1 with a rule for a refusal", async () => {
    const here = process.cwd();
    process.chdir(tempRepo().root);
    try {
      expect((await run("branch", "wip/x", "what")).code).toBe(2);
      expect((await run("branch", "feat/ok")).code).toBe(2);
      expect((await run("hold")).code).toBe(2);
      expect((await run("log", "open", "feat/x")).code).toBe(2);
      const refused = await run("finish");
      expect(refused.code).toBe(1);
      expect(refused.err).toContain("vibes-flow: refused (on-main)");
      expect((await run("unhold", "nothing")).err).toContain("refused (no-hold)");
      expect(await run("hold", "a snag")).toMatchObject({ code: 0 });
      expect((await run("unhold", "a snag")).out).toBe("- HOLD cleared: a snag");
    } finally {
      process.chdir(here);
    }
  });

  it("gives every flag its own help line (no gunshi `no-` key borrowing another's)", async () => {
    for (const cmd of [
      "branch",
      "ceremony",
      "commit",
      "finish",
      "hold",
      "log",
      "status",
      "unhold",
    ]) {
      const lines = (await run(cmd, "--help")).out.split("\n");
      const borrowed = lines.filter(
        (l) => /Display this version/.test(l) && !/--version\b/.test(l),
      );
      expect({ cmd, borrowed }).toEqual({ cmd, borrowed: [] });
    }
    const commit = (await run("commit", "--help")).out;
    expect(commit).toMatch(/--push\s+With --apply: push/);
    expect(commit).toMatch(/--no-push\s+Negatable of --push/);
    const ceremony = (await run("ceremony", "--help")).out;
    expect(ceremony).toMatch(/--skip-version\s+Outside GitHub mode: skip the version step/);
    expect(ceremony).not.toContain("--no-version");
  });

  it("still takes --no-version (hidden alias of --skip-version)", async () => {
    const here = process.cwd();
    process.chdir(tempRepo().root);
    try {
      // On main the ceremony refuses (exit 1), so the flag itself parsed (a usage error is 2).
      expect((await run("ceremony", "--no-version")).code).toBe(1);
      expect((await run("ceremony", "--skip-version")).code).toBe(1);
    } finally {
      process.chdir(here);
    }
  });
});
