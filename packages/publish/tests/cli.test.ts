import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import manifest from "../package.json" with { type: "json" };
import { main } from "../src/cli.ts";
import { commit, sh, tempRepo } from "./fixtures.ts";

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

describe("vibes-publish", () => {
  it("lists its commands with --help", async () => {
    const { code, out } = await run("--help");
    expect(code).toBe(0);
    for (const name of ["status", "changeset", "version", "release"]) expect(out).toContain(name);
  });

  it("prints the package version with --version", async () => {
    expect(await run("--version")).toMatchObject({ code: 0, out: manifest.version });
  });

  it("exits 2 with a message on stderr for usage errors", async () => {
    for (const argv of [[], ["nope"], ["version", "--bogus"], ["status", "extra"]]) {
      const { code, out, err } = await run(...argv);
      expect({ argv, code }).toEqual({ argv, code: 2 });
      expect(err).toMatch(/^vibes-publish: /);
      expect(out).toBe("");
    }
  });

  it("works on the repo it runs in and reports failures as one line, exit 1", () => {
    const root = tempRepo();
    const status = spawnSync(process.execPath, [BIN, "status"], { cwd: root, encoding: "utf8" });
    expect(status).toMatchObject({ status: 0, stdout: "nothing to version\n" });
    const outside = spawnSync(process.execPath, [BIN, "status"], { cwd: "/", encoding: "utf8" });
    expect(outside.status).toBe(1);
    expect(outside.stderr).toMatch(/^vibes-publish: Command failed: git rev-parse/);
    expect(outside.stderr).not.toContain("    at ");
  });

  it("version --no-tag commits each version but makes no tag; the default tags", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "fix(web): a");
    const run = spawnSync(process.execPath, [BIN, "version", "--no-tag"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("chore(version): web@0.1.0");
    expect(run.stdout).not.toContain("tagged");
    expect(sh(root, "tag", "--list")).toBe("");
    expect(sh(root, "log", "-1", "--format=%s")).toBe("chore(version): web@0.1.0");

    const other = tempRepo();
    commit(other, "packages/web/a.ts", "a", "fix(web): a");
    spawnSync(process.execPath, [BIN, "version"], { cwd: other, encoding: "utf8" });
    expect(sh(other, "tag", "--list")).toContain("web@0.1.0");
  });
});
