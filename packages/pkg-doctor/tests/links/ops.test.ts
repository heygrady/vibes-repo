import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { findLinks, link, pin } from "../../src/links/index.ts";
import { repo, ROOT_PACKAGE, ROOT_PYPROJECT } from "../fixtures.ts";

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=T", ...args], {
    cwd,
    stdio: "ignore",
  });
}

/** A host repo with a TS and a Python package, committed, tagged at 0.2.0, optionally with a remote. */
function host(options: { remote?: string; publishes?: boolean } = {}): string {
  const root = repo({
    "packages/rig-ts/package.json": JSON.stringify({
      name: "@heygrady/rig-ts",
      version: "0.2.0",
      ...(options.publishes === false
        ? { private: true }
        : { publishConfig: { registry: "https://npm.pkg.github.com" } }),
    }),
    "packages/rig-core/pyproject.toml": '[project]\nname = "rig-core"\nversion = "0.2.0"\n',
  });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "init");
  git(root, "tag", "-a", "rig-core@0.1.0", "-m", "x");
  git(root, "tag", "-a", "rig-core@0.2.0", "-m", "x");
  git(root, "tag", "-a", "rig-ts@0.2.0", "-m", "x");
  if (options.remote) git(root, "remote", "add", "origin", options.remote);
  return root;
}

function consumer(): string {
  const root = repo({ "package.json": ROOT_PACKAGE, "pyproject.toml": ROOT_PYPROJECT });
  git(root, "init", "-q", "-b", "main");
  return root;
}

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");
const pkg = (root: string) =>
  JSON.parse(read(root, "package.json")) as {
    resolutions?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

describe("link", () => {
  it("links a TS package the way yarn link does: a portal in the root resolutions", () => {
    const from = host();
    const root = consumer();
    const done = link(root, join(from, "packages/rig-ts"));
    expect(done).toMatchObject({ language: "ts", name: "@heygrady/rig-ts", sync: [["yarn"]] });
    expect(pkg(root).resolutions?.["@heygrady/rig-ts"]).toMatch(/^portal:\/.*packages\/rig-ts$/);
    expect(pkg(root).devDependencies?.["@heygrady/rig-ts"]).toBe("*");
  });

  it("links a Python package as an editable path source and a root dependency", () => {
    const from = host();
    const root = consumer();
    expect(link(root, join(from, "packages/rig-core"))).toMatchObject({
      language: "py",
      sync: [["uv", "sync", "--inexact"]],
    });
    const toml = read(root, "pyproject.toml");
    expect(toml).toMatch(
      /^rig-core = \{ path = "\.\.\/.*packages\/rig-core", editable = true \}$/m,
    );
    expect(toml).toContain('  "rig-core",');
    expect(toml).toContain("alpha = { workspace = true }");
    expect(toml).toContain('[dependency-groups]\ndev = ["pytest>=8"]');
  });

  it("refuses a folder with no manifest and a package in this repo", () => {
    const root = consumer();
    expect(link(root, join(host(), "packages"))).toMatch(/no package.json or pyproject.toml/);
    expect(link(root, root)).toMatch(/is in this repo/);
  });
});

describe("pin", () => {
  it("pins a linked Python package to the host's newest tag, from its remote", () => {
    const from = host({ remote: "git@github.com:heygrady/rig.git" });
    const root = consumer();
    link(root, join(from, "packages/rig-core"));
    const done = pin(root, "rig-core");
    expect(done).toMatchObject({
      sync: [
        ["uv", "lock", "--upgrade-package", "rig-core"],
        ["uv", "sync", "--inexact"],
      ],
    });
    expect(read(root, "pyproject.toml")).toContain(
      'rig-core = { git = "ssh://git@github.com/heygrady/rig.git", tag = "rig-core@0.2.0", subdirectory = "packages/rig-core" }',
    );
    expect(findLinks(root)).toEqual([
      expect.objectContaining({ name: "rig-core", state: "pinned", tag: "rig-core@0.2.0" }),
    ]);
  });

  it("moves a pinned Python package to another tag (a bump)", () => {
    const from = host({ remote: "https://github.com/heygrady/rig.git" });
    const root = consumer();
    link(root, join(from, "packages/rig-core"));
    pin(root, "rig-core", { tag: "rig-core@0.1.0" });
    pin(root, "rig-core", { tag: "rig-core@0.2.0" });
    expect(read(root, "pyproject.toml")).toContain('tag = "rig-core@0.2.0"');
    expect(read(root, "pyproject.toml").match(/^rig-core = /gm)).toHaveLength(1);
  });

  it("leaves the link alone when the host has no remote", () => {
    const from = host();
    const root = consumer();
    link(root, join(from, "packages/rig-core"));
    const before = read(root, "pyproject.toml");
    expect(pin(root, "rig-core")).toMatch(/has no remote/);
    expect(read(root, "pyproject.toml")).toBe(before);
  });

  it("pins a linked TS package to a ^ range and drops the portal", () => {
    const from = host();
    const root = consumer();
    link(root, join(from, "packages/rig-ts"));
    expect(pin(root, "@heygrady/rig-ts")).toMatchObject({ language: "ts" });
    expect(pkg(root).resolutions).toBeUndefined();
    expect(pkg(root).devDependencies?.["@heygrady/rig-ts"]).toBe("^0.2.0");
  });

  it("leaves a TS link alone when the host package is not set up to publish", () => {
    const from = host({ publishes: false });
    const root = consumer();
    link(root, join(from, "packages/rig-ts"));
    expect(pin(root, "@heygrady/rig-ts")).toMatch(/not published/);
    expect(pkg(root).resolutions?.["@heygrady/rig-ts"]).toMatch(/^portal:/);
  });
});

describe("links", () => {
  it("lists TS and Python links, and pins in a GitHub Packages scope", () => {
    const from = host();
    const root = consumer();
    link(root, join(from, "packages/rig-ts"));
    link(root, join(from, "packages/rig-core"));
    expect(findLinks(root).map((l) => `${l.language} ${l.state} ${l.name}`)).toEqual([
      "ts linked @heygrady/rig-ts",
      "py linked rig-core",
    ]);
  });
});
