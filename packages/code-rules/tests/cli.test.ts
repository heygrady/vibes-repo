import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import manifest from "../package.json" with { type: "json" };
import { main } from "../src/cli.ts";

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

describe("code-rules", () => {
  it("describes its one command with --help", async () => {
    const { code, out } = await run("--help");
    expect(code).toBe(0);
    expect(out).toContain("[<root>]");
  });

  it("prints the package version with --version", async () => {
    expect(await run("--version")).toMatchObject({ code: 0, out: manifest.version });
  });

  it("exits 2 with a message on stderr for usage errors", async () => {
    for (const argv of [["--bogus"], ["a", "b"], ["/no/such/repo"]]) {
      const { code, out, err } = await run(...argv);
      expect({ argv, code }).toEqual({ argv, code: 2 });
      expect(err).toMatch(/^code-rules: /);
      expect(out).toBe("");
    }
  });

  it("exits 1 when the repo has an error, 0 when it is clean", async () => {
    const root = mkdtempSync(join(tmpdir(), "code-rules-cli-"));
    expect(await run(root)).toMatchObject({ code: 0, out: "code rules: ok" });
    writeFileSync(join(root, "package.json"), '{ "workspaces": ["packages/*"] }\n');
    const big = join(root, "packages/big/src");
    await import("node:fs").then((fs) => fs.mkdirSync(big, { recursive: true }));
    writeFileSync(join(root, "packages/big/package.json"), '{ "name": "@demo/big" }\n');
    writeFileSync(join(big, "index.ts"), "export const x = 1;\n".repeat(600));
    const { code, out } = await run(root);
    expect(code).toBe(1);
    expect(out).toContain("1 error(s)");
  });
});
