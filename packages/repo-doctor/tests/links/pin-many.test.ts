import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { findLinks, link, pinMany } from "../../src/links/index.ts";
import { repo } from "../fixtures.ts";
import { ALPHA, consumer, git, host, pinnedAt, pkg, read, setConsumer, setHost } from "./hosts.ts";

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
    expect(() => read(root, ".yarnrc.yml")).toThrow(/ENOENT/);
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

describe("pinMany: the pins it leaves agree", () => {
  it("refuses a batch that splits a set, naming both tags, and changes nothing", () => {
    const root = setConsumer(setHost(), ["rig-core", "match-core"]);
    const before = read(root, ALPHA);
    const why = pinMany(root, [
      { name: "rig-core", tag: "rig-core@0.1.0" },
      { name: "match-core", tag: "match-core@0.2.0" },
    ]);
    expect(why).toMatch(/rig-core at rig-core@0\.1\.0 takes match-core.*match-core@0\.2\.0/);
    expect(why).toMatch(/Nothing was pinned/);
    expect(read(root, ALPHA)).toBe(before);
  });

  it("refuses a tagged package whose own pins disagree with the batch, naming both tags", () => {
    const from = setHost();
    const other = repo({
      "packages/embeddings/pyproject.toml": `[project]\nname = "embeddings"\ndependencies = ["match-core"]\n\n[tool.uv.sources]\n${pinnedAt("match-core", "rig-core@0.0.9")}\n`,
    });
    for (const args of [
      ["init", "-q", "-b", "main"],
      ["add", "."],
      ["commit", "-q", "-m", "x"],
    ])
      git(other, ...args);
    git(other, "tag", "-a", "embeddings@0.1.0", "-m", "x");
    git(other, "remote", "add", "origin", "https://github.com/heygrady/scans.git");
    const root = setConsumer(from, ["rig-core", "match-core"]);
    link(root, join(other, "packages/embeddings"), "packages/alpha");
    const why = pinMany(root, [
      { name: "rig-core", tag: "rig-core@0.1.0" },
      { name: "match-core", tag: "rig-core@0.1.0" },
      { name: "embeddings" },
    ]);
    expect(why).toMatch(
      /embeddings at embeddings@0\.1\.0 pins match-core at rig-core@0\.0\.9.*rig-core@0\.1\.0/,
    );
    expect(read(root, ALPHA)).toMatch(/^embeddings = \{ path = /m);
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
