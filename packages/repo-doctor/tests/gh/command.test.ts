import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { main } from "../../src/main.ts";
import { offCount, renderReport } from "../../src/gh/index.ts";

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

describe("repo-doctor gh", () => {
  it("is listed, with its flags, in --help", async () => {
    expect((await run("--help")).out).toContain("gh");
    const help = await run("gh", "--help");
    expect(help.out).toContain("--repo");
    expect(help.out).toContain("--json");
  });

  it("exits 2 for an unknown flag or an extra argument", async () => {
    expect((await run("gh", "--bogus")).code).toBe(2);
    expect((await run("gh", "extra")).code).toBe(2);
  });
});

describe("the report", () => {
  const report = {
    repo: "o/r",
    mode: "github" as const,
    rows: [
      { status: "ok" as const, check: "gh auth", detail: "fine" },
      { status: "warn" as const, check: "actions", detail: "off", fix: "gh api ..." },
    ],
  };

  it("prints a table with the fix under a warning, and counts what is off", () => {
    const text = renderReport(report);
    expect(text).toContain("o/r (github mode)");
    expect(text).toMatch(/warn actions {2}off\n\s+fix: gh api \.\.\./);
    expect(text).toMatch(/gh doctor: 1 to look at$/);
    expect(offCount(report)).toBe(1);
  });
});
