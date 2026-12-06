import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { findLinks, pinLatest, withDrift } from "../../src/links/index.ts";
import { repo } from "../fixtures.ts";
import { pinnedAt, setHost } from "./hosts.ts";
import { tempDir } from "../temp.ts";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    stdio: "ignore",
  });

/** `<projects>/hostrepo`: a TS `tool` and a Python `lib`, each tagged 0.1.0 and 0.2.0. */
function projects(): string {
  const dir = tempDir("pin-latest-");
  const host = join(dir, "hostrepo");
  mkdirSync(join(host, "packages/tool"), { recursive: true });
  mkdirSync(join(host, "packages/lib"), { recursive: true });
  writeFileSync(
    join(host, "packages/tool/package.json"),
    JSON.stringify({ name: "@heygrady/hostrepo-tool" }),
  );
  writeFileSync(join(host, "packages/lib/pyproject.toml"), '[project]\nname = "lib"\n');
  git(host, "init", "-q", "-b", "main");
  git(host, "add", ".");
  git(host, "commit", "-q", "-m", "init");
  for (const tag of ["tool@0.1.0", "tool@0.2.0", "lib@0.1.0", "lib@0.2.0"])
    git(host, "tag", "-a", tag, "-m", "x");
  return dir;
}

const YARNRC = `npmScopes:\n  heygrady:\n    npmRegistryServer: "https://npm.pkg.github.com"\n\nnpmPreapprovedPackages: ["@heygrady/*"]\n`;
const SOURCE = (tag: string) =>
  `[project]\nname = "c"\ndependencies = ["lib"]\n\n[tool.uv.sources]\nlib = { git = "https://github.com/heygrady/hostrepo.git", tag = "${tag}", subdirectory = "packages/lib" }\n`;

function consumer(range: string, tag: string): string {
  return repo({
    "package.json": JSON.stringify({ devDependencies: { "@heygrady/hostrepo-tool": range } }),
    ".yarnrc.yml": YARNRC,
    "pyproject.toml": SOURCE(tag),
  });
}

describe("pin --latest", () => {
  it("re-pins every pinned package behind its host checkout, both languages, as one change", () => {
    const dir = projects();
    const root = consumer("^0.1.0", "lib@0.1.0");
    const done = pinLatest(root, dir, tempDir("no-standard-"));
    expect(typeof done).not.toBe("string");
    expect(readFileSync(join(root, "package.json"), "utf8")).toContain('"^0.2.0"');
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).toContain('tag = "lib@0.2.0"');
    const sync = (done as { sync: readonly (readonly string[])[] }[]).flatMap((r) => r.sync);
    expect(sync).toContainEqual(["yarn"]);
    expect(sync).toContainEqual(["uv", "lock", "--upgrade-package", "lib"]);
  });

  it("changes nothing when every pin is already at its host's newest tag", () => {
    const root = consumer("^0.2.0", "lib@0.2.0");
    const before = readFileSync(join(root, "package.json"), "utf8");
    expect(pinLatest(root, projects(), tempDir("no-standard-"))).toEqual([]);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(before);
  });

  it("moves a Python package with its set: match-core stays on its dependent's release", () => {
    const dir = tempDir("pin-latest-set-");
    symlinkSync(setHost(), join(dir, "rig"));
    const pins = ["match-core@0.1.0", "rig-core@0.1.0"];
    const root = repo({
      "pyproject.toml": `[project]\nname = "c"\ndependencies = ["match-core", "rig-core"]\n\n[tool.uv.sources]\n${pinnedAt("match-core", pins[0] ?? "")}\n${pinnedAt("rig-core", pins[1] ?? "")}\n`,
    });
    // match-core@0.2.0 is newer, but rig-core@0.1.0 (its dependent's newest) is the set's tag.
    expect(typeof pinLatest(root, dir, tempDir("no-standard-"))).not.toBe("string");
    const toml = readFileSync(join(root, "pyproject.toml"), "utf8");
    expect(toml).toContain(pinnedAt("match-core", "rig-core@0.1.0"));
    expect(toml).toContain(pinnedAt("rig-core", "rig-core@0.1.0"));
  });

  it("takes the newest tag whose requires-python admits the repo's Python, and says which it skipped", () => {
    const dir = tempDir("pin-latest-python-");
    const host = join(dir, "hostrepo");
    mkdirSync(join(host, "packages/lib"), { recursive: true });
    const manifest = join(host, "packages/lib/pyproject.toml");
    git(host, "init", "-q", "-b", "main");
    for (const [tag, requires] of [
      ["lib@0.1.0", ">=3.11"],
      ["lib@0.2.0", ">=3.11"],
      ["lib@0.3.0", ">=3.13"],
    ] as const) {
      writeFileSync(manifest, `[project]\nname = "lib"\nrequires-python = "${requires}"\n`);
      git(host, "add", ".");
      git(host, "commit", "-q", "--allow-empty", "-m", tag);
      git(host, "tag", "-a", tag, "-m", "x");
    }
    const standard = tempDir("no-standard-");
    const on312 = repo({
      "pyproject.toml": SOURCE("lib@0.1.0").replace(
        'name = "c"',
        'name = "c"\nrequires-python = ">=3.12"',
      ),
    });
    expect(withDrift(findLinks(on312), dir, standard, on312)).toEqual([
      expect.objectContaining({
        latest: "lib@0.2.0",
        skipped: expect.stringContaining("lib@0.3.0 (requires-python >=3.13)"),
      }),
    ]);
    expect(typeof pinLatest(on312, dir, standard)).not.toBe("string");
    expect(readFileSync(join(on312, "pyproject.toml"), "utf8")).toContain('tag = "lib@0.2.0"');
    const on313 = repo({
      "pyproject.toml": SOURCE("lib@0.1.0").replace(
        'name = "c"',
        'name = "c"\nrequires-python = ">=3.13"',
      ),
    });
    expect(typeof pinLatest(on313, dir, standard)).not.toBe("string");
    expect(readFileSync(join(on313, "pyproject.toml"), "utf8")).toContain('tag = "lib@0.3.0"');
  });
});
