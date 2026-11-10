import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import manifest from "../package.json" with { type: "json" };
import { main } from "../src/main.ts";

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
  it("prints its usage with --help", async () => {
    const { code, out } = await run("--help");
    expect(code).toBe(0);
    expect(out).toContain("repo-doctor");
  });

  it("prints the package version with --version", async () => {
    expect(await run("--version")).toMatchObject({ code: 0, out: manifest.version });
  });

  it("exits 2 with a message on stderr when no command is named", async () => {
    const { code, err } = await run();
    expect(code).toBe(2);
    expect(err).toContain("name a command");
  });

  it("exits 2 for an unknown flag", async () => {
    const { code, err } = await run("--bogus");
    expect(code).toBe(2);
    expect(err).toContain("--bogus");
  });

  it("lists its commands with --help", async () => {
    const { out } = await run("--help");
    for (const name of ["gh", "new-repo", "link", "pin", "unlink", "links", "rename"])
      expect(out).toContain(name);
  });

  it("exits 2 with a message on stderr for the commands' usage errors", async () => {
    const cases = [
      ["new-repo"],
      ["new-repo", "/tmp/never-made", "--name", "acme", "--keep", "ts,rb"],
      ["pin"],
      ["pin", "--latest", "--tag", "x@0.1.0"],
      ["gh", "bogus"],
    ];
    for (const argv of cases) {
      const { code, out, err } = await run(...argv);
      expect({ argv, code }).toEqual({ argv, code: 2 });
      expect(err).toMatch(/^repo-doctor: /);
      expect(out).toBe("");
    }
  });
});
