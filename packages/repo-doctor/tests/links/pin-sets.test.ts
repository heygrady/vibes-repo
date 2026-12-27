import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { pinLatest, pinNamed } from "../../src/links/index.ts";
import { repo } from "../fixtures.ts";
import { tempDir } from "../temp.ts";

const URL = "https://github.com/heygrady/example-models.git";
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    stdio: "ignore",
  });

const py = (name: string, deps: string[] = []) =>
  `[project]\nname = "${name}"\nversion = "0"\ndependencies = ${JSON.stringify(deps)}\n${
    deps.length > 0
      ? `\n[tool.uv.sources]\n${deps.map((d) => `${d} = { workspace = true }`).join("\n")}\n`
      : ""
  }`;

const source = (name: string, tag: string) =>
  `${name} = { git = "${URL}", tag = "${tag}", subdirectory = "packages/${name}" }`;
const override = (name: string, tag: string) =>
  `  "${name} @ git+${URL}@${tag.replace("@", "%40")}#subdirectory=packages/${name}",`;

/** A model-hosting repo in a projects folder: host-core's own old tags, then rig-core@0.1.0 and 0.2.0 for the set. */
function projects(): string {
  const dir = tempDir("pin-sets-");
  const host = join(dir, "example-models");
  for (const n of ["host-core", "match-core", "rig-core"])
    mkdirSync(join(host, "packages", n), { recursive: true });
  writeFileSync(join(host, "packages/host-core/pyproject.toml"), py("host-core"));
  git(host, "init", "-q", "-b", "main");
  git(host, "remote", "add", "origin", URL);
  const commit = (tag: string) => {
    git(host, "add", ".");
    git(host, "commit", "-q", "--allow-empty", "-m", tag);
    git(host, "tag", "-a", tag, "-m", "x");
  };
  // host-core's newest own tags predate rig-core depending on it.
  commit("host-core@0.1.0");
  commit("host-core@0.2.0");
  writeFileSync(join(host, "packages/match-core/pyproject.toml"), py("match-core"));
  writeFileSync(
    join(host, "packages/rig-core/pyproject.toml"),
    py("rig-core", ["host-core", "match-core"]),
  );
  commit("rig-core@0.1.0");
  commit("rig-core@0.2.0");
  return dir;
}

const MEMBERS = {
  "packages/a/pyproject.toml": `[project]\nname = "a"\ndependencies = ["rig-core", "host-core"]\n\n[tool.uv.sources]\n${source("rig-core", "rig-core@0.1.0")}\n${source("host-core", "host-core@0.1.0")}\n`,
  // names only match-core, with a comment after the dependency; a package.json beside it (a TS or Deno side)
  "packages/b/pyproject.toml": `[project]\nname = "b"\ndependencies = [\n  "match-core", # box overlap\n  "other",\n]\n\n[tool.uv.sources]\nother = { workspace = true }\n${source("match-core", "rig-core@0.1.0")}\n`,
  "packages/b/package.json": JSON.stringify({ name: "b-ts", version: "0.0.0" }),
};

const OVERRIDES = `[tool.uv]\noverride-dependencies = [\n  # unrelated pin and comment stay\n  "sentencepiece>=0.2.1",\n  # the set\n${["host-core", "match-core", "rig-core"].map((n) => override(n, "rig-core@0.1.0")).join("\n")}\n]\n`;

const consumer = () =>
  repo({
    "pyproject.toml": `[project]\nname = "c"\nversion = "0"\n\n${OVERRIDES}`,
    ...MEMBERS,
  });
const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

describe("pin moves a package set in every member and the overrides", () => {
  it("moves a member that names only match-core (and has a package.json beside its pyproject)", () => {
    const dir = projects();
    const root = consumer();
    const done = pinNamed(root, "match-core", { tag: "rig-core@0.2.0" }, dir);
    expect(typeof done).not.toBe("string");
    expect(read(root, "packages/b/pyproject.toml")).toContain(
      source("match-core", "rig-core@0.2.0"),
    );
    expect(read(root, "packages/b/pyproject.toml")).toContain('"match-core", # box overlap');
  });

  it("moves the root override lines with the sources, leaving other lines and comments alone", () => {
    const dir = projects();
    const root = consumer();
    const done = pinNamed(root, "match-core", { tag: "rig-core@0.2.0" }, dir);
    expect(typeof done).not.toBe("string");
    const toml = read(root, "pyproject.toml");
    for (const n of ["host-core", "match-core", "rig-core"])
      expect(toml).toContain(override(n, "rig-core@0.2.0"));
    expect(toml).not.toContain("0.1.0");
    expect(toml).toContain('  "sentencepiece>=0.2.1",');
    expect(toml).toContain("# unrelated pin and comment stay");
    expect(toml).toContain("# the set");
  });
});

describe("pin --latest moves a sibling set at one tag", () => {
  it("takes host-core to the set's tag when its own newest tag is older", () => {
    const dir = projects();
    const root = consumer();
    const done = pinLatest(root, dir, tempDir("no-standard-"));
    expect(typeof done).not.toBe("string");
    for (const m of ["a", "b"])
      expect(read(root, `packages/${m}/pyproject.toml`)).not.toContain("0.1.0");
    expect(read(root, "packages/a/pyproject.toml")).toContain(
      source("host-core", "rig-core@0.2.0"),
    );
    expect(read(root, "pyproject.toml")).toContain(override("host-core", "rig-core@0.2.0"));
  });

  it("takes either tag when one release tagged both packages on one commit", () => {
    const dir = projects();
    const host = join(dir, "example-models");
    git(host, "commit", "-q", "--allow-empty", "-m", "release");
    for (const tag of ["host-core@0.3.0", "rig-core@0.3.0"]) git(host, "tag", "-a", tag, "-m", "x");
    const root = consumer();
    expect(typeof pinLatest(root, dir, tempDir("no-standard-"))).not.toBe("string");
    const a = read(root, "packages/a/pyproject.toml");
    expect(a).not.toMatch(/@0\.[12]\.0/);
    expect(new Set(a.match(/[a-z]+-core@0\.3\.0/g)).size).toBe(1); // one tag for the set
  });
});
