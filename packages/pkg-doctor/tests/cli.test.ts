import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import manifest from "../package.json" with { type: "json" };
import { main } from "../src/cli.ts";
import { ALPHA_PYPROJECT, healthyRepo, repo } from "./fixtures.ts";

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

/** Run the bin as a program in `cwd`: the commands work on the repo they run in. */
function program(cwd: string, ...argv: string[]): { code: number | null; out: string } {
  const done = spawnSync(process.execPath, [BIN, ...argv], { cwd, encoding: "utf8" });
  return { code: done.status, out: done.stdout + done.stderr };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pkg-doctor", () => {
  it("lists its commands with --help", async () => {
    const { code, out } = await run("--help");
    expect(code).toBe(0);
    for (const name of ["check", "fix", "baseline", "new", "skills", "storage"])
      expect(out).toContain(name);
  });

  it("prints the package version with --version", async () => {
    expect(await run("--version")).toMatchObject({ code: 0, out: manifest.version });
  });

  it("lists every kind with new --list", async () => {
    const { code, out } = await run("new", "--list");
    expect(code).toBe(0);
    for (const kind of ["ts", "py", "ts-cli", "py-cli"]) expect(out).toContain(`${kind}  `);
  });

  it("exits 2 with a message on stderr for usage errors", async () => {
    const cases = [
      ["--bogus"],
      ["new"],
      ["new", "rb", "tools/x"],
      ["new", "ts", "a", "b"],
      ["no/such/dir"],
      ["baseline", "--bogus"],
      ["--config", "/no/such/pkg-doctor.json"],
      ["fix", "--rule", "no-such-rule"],
    ];
    for (const argv of cases) {
      const { code, out, err } = await run(...argv);
      expect({ argv, code }).toEqual({ argv, code: 2 });
      expect(err).toMatch(/^pkg-doctor: /);
      expect(out).toBe("");
    }
  });

  it("hands a moved command to repo-doctor with one moved: line, keeping its exit code", async () => {
    const help = await run("gh", "--help");
    expect(help).toMatchObject({ code: 0, err: "moved: yarn repo-doctor gh" });
    expect(help.out).toContain("--apply");
    for (const name of ["new-repo", "link", "pin", "unlink", "links", "rename"])
      expect((await run("--help")).out).toContain(`moved: yarn repo-doctor ${name}`);
    const usage = await run("pin");
    expect(usage.code).toBe(2);
    expect(usage.err.split("\n")[0]).toBe("moved: yarn repo-doctor pin");
    expect(usage.err).toContain("repo-doctor: a package name is required");
    const root = repo({ "package.json": "{}" });
    const refused = program(root, "link", join(root, "no-such-package"));
    expect(refused.code).toBe(1);
    expect(refused.out).toMatch(/^moved: yarn repo-doctor link\nrepo-doctor: /);
  });

  it("checks the repo it runs in, with no command or with folders in its place", () => {
    const root = healthyRepo();
    expect(program(root)).toEqual({ code: 0, out: "pkg-doctor: ok\n" });
    expect(program(root, "packages/alpha")).toEqual({ code: 0, out: "pkg-doctor: ok\n" });
  });

  it("fix does only what the errors need: a stray test (a warning) stays until --rule or --all", () => {
    const root = healthyRepo({
      "packages/beta/pyproject.toml": ALPHA_PYPROJECT.replaceAll("alpha", "beta"),
      "packages/beta/src/beta/__init__.py": "",
      "packages/beta/src/beta/test_x.py": "",
      "packages/beta/README.md": "",
      "packages/beta/docs/x.md": "",
    });
    const dry = program(root, "fix", "--dry-run");
    expect(dry.out).toContain("would fix 3:");
    expect(dry.out).not.toContain("tests-layout");
    expect(program(root, "fix", "--no-sync").out).toContain("next: uv lock");
    expect(existsSync(join(root, "packages/beta/src/beta/test_x.py"))).toBe(true);
    expect(program(root).out).toContain("(fixable: pkg-doctor fix --rule tests-layout)");
    program(root, "fix", "--all", "--no-sync");
    expect(existsSync(join(root, "packages/beta/tests/test_x.py"))).toBe(true);
  });

  it("reads a boolean flag before a valued one (the old parser took --dry-run's neighbour)", () => {
    const root = healthyRepo();
    const { code, out } = program(
      root,
      "new",
      "ts-cli",
      "tools/report",
      "--dry-run",
      "-d",
      "Reports",
    );
    expect(code).toBe(0);
    expect(out).toContain("would create tools/report");
    expect(existsSync(join(root, "tools/report"))).toBe(false);
  });

  it("baseline --init with --config writes beside that config; the check then passes", () => {
    const root = healthyRepo({ "tools/scripts/run.py": "" });
    const elsewhere = repo({ "pkg-doctor.json": "{}" });
    const config = join(elsewhere, "pkg-doctor.json");
    expect(program(root, "--config", config).code).toBe(1);
    expect(program(root, "baseline", "--init", "--config", config).code).toBe(0);
    expect(existsSync(join(elsewhere, "pkg-doctor.baseline.json"))).toBe(true);
    expect(existsSync(join(root, "pkg-doctor.baseline.json"))).toBe(false);
    expect(program(root, "--config", config)).toMatchObject({
      code: 0,
      out: expect.stringMatching(/^pkg-doctor: ok; legacy: 1 baselined/),
    });
    expect(program(root, "baseline", "--init", "--config", config).code).toBe(1);
  });
});
