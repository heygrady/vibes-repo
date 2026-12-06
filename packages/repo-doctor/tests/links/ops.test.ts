import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { findLinks, link, pin, pinNamed } from "../../src/links/index.ts";
import { ROOT_PYPROJECT } from "../fixtures.ts";
import { ALPHA, consumer, host, pinnedAt, pkg, read, setConsumer, setHost } from "./hosts.ts";
import { tempDir } from "../temp.ts";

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
  it("pins a package neither linked nor pinned in one step, found by name in the checkouts", () => {
    const projects = tempDir("first-pin-");
    symlinkSync(host({ remote: "git@github.com:heygrady/rig.git" }), join(projects, "rig"));
    const standard = tempDir("no-standard-");
    // Nothing declares it: the root's dev group takes it as tooling, the source beside it.
    const root = consumer({ declares: false });
    const done = pin(root, "rig-core", {}, projects, standard);
    expect(done).toMatchObject({ language: "py", name: "rig-core" });
    const toml = read(root, "pyproject.toml");
    expect(toml).toContain(
      'rig-core = { git = "ssh://git@github.com/heygrady/rig.git", tag = "rig-core@0.2.0", subdirectory = "packages/rig-core" }',
    );
    expect(toml).toMatch(/dev = \[[^\]]*"rig-core"/);
    // One member declares it: the source goes there, as link would put it.
    const used = consumer();
    expect(typeof pin(used, "rig-core", {}, projects, standard)).not.toBe("string");
    expect(read(used, ALPHA)).toContain('tag = "rig-core@0.2.0"');
    expect(read(used, "pyproject.toml")).not.toContain("rig-core");
    // No checkout has it: says so, and changes nothing.
    expect(pin(consumer(), "nowhere-core", {}, projects, standard)).toContain("no checkout under");
  });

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

  it("pins a workspace sibling with it, at one tag: its dependent's newest, by either name", () => {
    const from = setHost();
    for (const name of ["match-core", "rig-core"]) {
      const root = setConsumer(from, ["rig-core", "match-core", "lone"]);
      expect(pinNamed(root, name)).toMatchObject([
        { language: "py", name: "match-core, rig-core" },
      ]);
      // match-core's own newest is 0.2.0, but rig-core@0.1.0 is the commit rig-core was released with.
      expect(read(root, ALPHA)).toContain(pinnedAt("match-core", "rig-core@0.1.0"));
      expect(read(root, ALPHA)).toContain(pinnedAt("rig-core", "rig-core@0.1.0"));
      expect(read(root, ALPHA)).toMatch(/^lone = \{ path = /m);
    }
  });

  it("pins the set at --tag when one is given, and a package with no tie alone", () => {
    const from = setHost();
    const root = setConsumer(from, ["rig-core", "match-core", "lone"]);
    pinNamed(root, "rig-core", { tag: "match-core@0.2.0" });
    expect(read(root, ALPHA)).toContain(pinnedAt("rig-core", "match-core@0.2.0"));
    expect(read(root, ALPHA)).toContain(pinnedAt("match-core", "match-core@0.2.0"));
    expect(pinNamed(root, "lone")).toMatchObject([{ name: "lone" }]);
    expect(read(root, ALPHA)).toContain(pinnedAt("lone", "lone@0.1.0"));
  });

  it("says why when the set's dependents' newest tags are different commits, naming both", () => {
    const from = setHost({ other: true });
    const root = setConsumer(from, ["rig-core", "other-core", "match-core"]);
    const before = read(root, ALPHA);
    const why = pinNamed(root, "match-core");
    expect(why).toMatch(/newest tags .* name different commits: pass --tag/);
    for (const tag of ["rig-core@0.1.0", "other-core@0.1.0"]) expect(why).toContain(tag);
    expect(read(root, ALPHA)).toBe(before);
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
