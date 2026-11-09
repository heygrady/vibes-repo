import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { findLinks, link, pin, pinMany } from "../../src/links/index.ts";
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

/** A consumer whose member alpha declares rig-core (`declares: false` leaves it out). */
function consumer(options: { declares?: boolean; files?: Record<string, string> } = {}): string {
  const deps = options.declares === false ? "[]" : '["rig-core"]';
  const root = repo({
    "package.json": ROOT_PACKAGE,
    "pyproject.toml": ROOT_PYPROJECT,
    "packages/alpha/pyproject.toml": `[project]\nname = "alpha"\ndependencies = ${deps}\n`,
    ...options.files,
  });
  git(root, "init", "-q", "-b", "main");
  return root;
}

const ALPHA = "packages/alpha/pyproject.toml";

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

  it("links a Python package where uv add --editable puts it: the declaring member's sources", () => {
    const from = host();
    const root = consumer();
    expect(link(root, join(from, "packages/rig-core"))).toMatchObject({
      language: "py",
      sync: [
        ["uv", "lock"],
        ["uv", "sync", "--inexact"],
      ],
    });
    expect(read(root, ALPHA)).toMatch(
      /^rig-core = \{ path = "\.\.\/\.\.\/\.\.\/.*packages\/rig-core", editable = true \}$/m,
    );
    expect(read(root, "pyproject.toml")).toBe(ROOT_PYPROJECT);
  });

  it("refuses a package no member declares, and --to declares it in that member", () => {
    const from = host();
    const root = consumer({ declares: false });
    expect(link(root, join(from, "packages/rig-core"))).toMatch(/no uv member declares rig-core/);
    expect(read(root, ALPHA)).not.toContain("rig-core");
    link(root, join(from, "packages/rig-core"), "packages/alpha");
    expect(read(root, ALPHA)).toContain('  "rig-core",');
    expect(read(root, ALPHA)).toMatch(/^rig-core = \{ path = /m);
  });

  it("moves an old root link into the member, dropping the root's source and dependency", () => {
    const from = host();
    const rootToml = ROOT_PYPROJECT.replace(
      'dependencies = ["alpha"]',
      'dependencies = ["alpha", "rig-core"]',
    ).replace(
      "alpha = { workspace = true }",
      'alpha = { workspace = true }\nrig-core = { path = "../old/rig-core", editable = true }',
    );
    const root = consumer({ files: { "pyproject.toml": rootToml } });
    link(root, join(from, "packages/rig-core"));
    expect(read(root, "pyproject.toml")).not.toContain("rig-core");
    expect(read(root, "pyproject.toml")).toContain("alpha = { workspace = true }");
    expect(read(root, ALPHA)).toMatch(/^rig-core = \{ path = /m);
  });

  it("keeps one shared root line when two members declare the package", () => {
    const from = host();
    const root = consumer({
      files: {
        "packages/beta/pyproject.toml": '[project]\nname = "beta"\ndependencies = ["rig-core"]\n',
      },
    });
    link(root, join(from, "packages/rig-core"));
    expect(read(root, "pyproject.toml")).toMatch(
      /^rig-core = \{ path = "\.\.\/.*", editable = true \}$/m,
    );
    expect(read(root, ALPHA)).not.toContain("path =");
  });

  it("links a TS package nothing declares into the workspace --to names", () => {
    const from = host();
    const root = consumer({ files: { "packages/web/package.json": '{"name":"@demo/web"}' } });
    link(root, join(from, "packages/rig-ts"), "packages/web");
    expect(pkg(root).devDependencies?.["@heygrady/rig-ts"]).toBeUndefined();
    expect(JSON.parse(read(root, "packages/web/package.json")).dependencies).toEqual({
      "@heygrady/rig-ts": "*",
    });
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
    expect(read(root, ALPHA)).toContain(
      'rig-core = { git = "ssh://git@github.com/heygrady/rig.git", tag = "rig-core@0.2.0", subdirectory = "packages/rig-core" }',
    );
    expect(findLinks(root)).toEqual([
      expect.objectContaining({ name: "rig-core", state: "pinned", tag: "rig-core@0.2.0" }),
    ]);
  });

  it("pins every member that links the package, not only the first", () => {
    const from = host({ remote: "https://github.com/heygrady/rig.git" });
    const beta = "packages/beta/pyproject.toml";
    const root = consumer({
      files: { [beta]: '[project]\nname = "beta"\ndependencies = ["rig-core"]\n' },
    });
    link(root, join(from, "packages/rig-core"), "packages/alpha");
    link(root, join(from, "packages/rig-core"), "packages/beta");
    pin(root, "rig-core");
    for (const manifest of [ALPHA, beta]) {
      expect(read(root, manifest)).toContain('tag = "rig-core@0.2.0"');
      expect(read(root, manifest)).not.toContain("path =");
    }
    expect(findLinks(root).filter((l) => l.state === "linked")).toEqual([]);
  });

  it("links every member that holds its own pinned source, with no --to", () => {
    const from = host({ remote: "https://github.com/heygrady/rig.git" });
    const beta = "packages/beta/pyproject.toml";
    const root = consumer({
      files: { [beta]: '[project]\nname = "beta"\ndependencies = ["rig-core"]\n' },
    });
    link(root, join(from, "packages/rig-core"), "packages/alpha");
    link(root, join(from, "packages/rig-core"), "packages/beta");
    pin(root, "rig-core");
    link(root, join(from, "packages/rig-core"));
    for (const manifest of [ALPHA, beta]) {
      expect(read(root, manifest)).toContain("path =");
      expect(read(root, manifest)).not.toContain("git =");
    }
    expect(read(root, "pyproject.toml")).not.toContain("rig-core =");
  });

  it("moves a pinned Python package to another tag (a bump)", () => {
    const from = host({ remote: "https://github.com/heygrady/rig.git" });
    const root = consumer();
    link(root, join(from, "packages/rig-core"));
    pin(root, "rig-core", { tag: "rig-core@0.1.0" });
    pin(root, "rig-core", { tag: "rig-core@0.2.0" });
    expect(read(root, ALPHA)).toContain('tag = "rig-core@0.2.0"');
    expect(read(root, ALPHA).match(/^rig-core = /gm)).toHaveLength(1);
  });

  it("leaves the link alone when the host has no remote", () => {
    const from = host();
    const root = consumer();
    link(root, join(from, "packages/rig-core"));
    const before = read(root, ALPHA);
    expect(pin(root, "rig-core")).toMatch(/has no remote/);
    expect(read(root, ALPHA)).toBe(before);
  });

  it("adds the GitHub Packages scope block to .yarnrc.yml when pinning a TS tool", () => {
    const from = host();
    const root = consumer();
    link(root, join(from, "packages/rig-ts"));
    pin(root, "@heygrady/rig-ts");
    expect(read(root, ".yarnrc.yml")).toMatch(
      /npmScopes:\n {2}heygrady:[\s\S]*npm\.pkg\.github\.com/,
    );
    pin(root, "@heygrady/rig-ts");
    expect(read(root, ".yarnrc.yml").match(/heygrady:/g)).toHaveLength(1);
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

describe("pinMany", () => {
  it("pins every link as one change with one install per language", () => {
    const from = host({ remote: "git@github.com:heygrady/rig.git" });
    const root = consumer();
    link(root, join(from, "packages/rig-ts"));
    link(root, join(from, "packages/rig-core"));
    const done = pinMany(root, [{ name: "@heygrady/rig-ts" }, { name: "rig-core" }]);
    expect(done).toMatchObject([
      { language: "ts", sync: [["yarn"]] },
      {
        language: "py",
        sync: [
          ["uv", "lock", "--upgrade-package", "rig-core"],
          ["uv", "sync", "--inexact"],
        ],
      },
    ]);
    expect(pkg(root).resolutions).toBeUndefined();
    expect(read(root, ".yarnrc.yml")).toContain('npmPreapprovedPackages: ["@heygrady/*"]');
  });

  it("refuses all of it, and leaves the tree as it was, when one link cannot be pinned", () => {
    const from = host(); // no remote: rig-core cannot be pinned
    const root = consumer();
    link(root, join(from, "packages/rig-ts"));
    link(root, join(from, "packages/rig-core"));
    const [pkgBefore, alphaBefore] = [read(root, "package.json"), read(root, ALPHA)];
    expect(pinMany(root, [{ name: "@heygrady/rig-ts" }, { name: "rig-core" }])).toMatch(
      /rig-core: .*no remote.*Nothing was pinned/,
    );
    expect(read(root, "package.json")).toBe(pkgBefore);
    expect(read(root, ALPHA)).toBe(alphaBefore);
    expect(() => read(root, ".yarnrc.yml")).toThrow();
  });

  it("names the missing tag and the repo that makes it", () => {
    const from = host({ remote: "git@github.com:heygrady/rig.git" });
    git(from, "tag", "-d", "rig-core@0.1.0");
    git(from, "tag", "-d", "rig-core@0.2.0");
    const root = consumer();
    link(root, join(from, "packages/rig-core"));
    const why = pinMany(root, [{ name: "rig-core" }]);
    expect(why).toMatch(/no rig-core@<version> tag in .*ceremony.*makes the tag/);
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
