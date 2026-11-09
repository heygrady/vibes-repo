import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  hotLinks,
  pinAll,
  pythonDependencies,
  sameTags,
} from "../../../src/features/ceremony/pin.ts";
import { sh, write } from "../../fixtures.ts";

/** A host repo with rig-core (depends on match-core) and match-core, each tagged. */
function host() {
  const root = mkdtempSync(join(tmpdir(), "vibes-flow-host-"));
  sh(root, "init", "-q", "-b", "main");
  sh(root, "config", "user.email", "t@e");
  sh(root, "config", "user.name", "T");
  write(
    root,
    "packages/rig-core/pyproject.toml",
    `[project]\nname = "rig-core"\nversion = "0.2.0"\ndependencies = [\n  "match_core>=0.1",\n  "pydantic",\n]\n`,
  );
  write(
    root,
    "packages/match-core/pyproject.toml",
    `[project]\nname = "match-core"\nversion = "0.1.0"\ndependencies = []\n`,
  );
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: init");
  sh(root, "tag", "match-core@0.1.0");
  sh(root, "tag", "rig-core@0.1.0");
  sh(root, "tag", "rig-core@0.2.0");
  return root;
}

describe("the same-tag rule", () => {
  it("reads a package's dependency names, normalised", () => {
    expect(pythonDependencies(join(host(), "packages/rig-core"))).toEqual([
      "match-core",
      "pydantic",
    ]);
    expect(pythonDependencies("/nonexistent")).toEqual([]);
  });

  it("pins a dependency at the depending package's tag", () => {
    const root = host();
    const links = [
      { language: "py" as const, name: "match-core", dir: join(root, "packages/match-core") },
      { language: "py" as const, name: "rig-core", dir: join(root, "packages/rig-core") },
    ];
    expect([...sameTags(links)]).toEqual([["match-core", "rig-core@0.2.0"]]);
  });

  it("never hands a tag across repos", () => {
    const vibes = host();
    const other = host();
    const links = [
      { language: "py" as const, name: "match-core", dir: join(vibes, "packages/match-core") },
      { language: "py" as const, name: "rig-core", dir: join(other, "packages/rig-core") },
    ];
    expect(sameTags(links).size).toBe(0);
  });

  it("leaves a lone link and TS links to the default", () => {
    const root = host();
    expect(
      sameTags([{ language: "py", name: "match-core", dir: join(root, "packages/match-core") }])
        .size,
    ).toBe(0);
    expect(sameTags([{ language: "ts", name: "@o/x", dir: root }]).size).toBe(0);
  });

  it("refuses to pin a link whose folder is not on this machine", () => {
    const root = host();
    expect(() =>
      pinAll(root, [{ language: "py", name: "x", dir: "/nonexistent/x" }], () => ({
        status: 0,
        output: "",
      })),
    ).toThrow(/pin-failed.*does not exist/);
  });
});

describe("the standing links", () => {
  // vibes-repo's checkout, which pkg-doctor treats as the standard.
  const std = join(import.meta.dirname, "../../../../..");
  const vibes = (prs: boolean) =>
    JSON.stringify({
      kind: "standards",
      visibility: "private",
      publish: { strategy: "registry", push: true, remote: "origin", destinations: ["tags"], prs },
      environments: { local: { memoryGiB: 8, accelerator: "mps" } },
    });
  const consumer = (prs: boolean) => {
    const root = mkdtempSync(join(tmpdir(), "vibes-flow-consumer-"));
    write(
      root,
      "package.json",
      JSON.stringify({
        name: "consumer",
        resolutions: { "@heygrady/code-rules": `portal:${join(std, "packages/code-rules")}` },
        devDependencies: { "@heygrady/code-rules": "*" },
      }),
    );
    write(root, "vibes.json", vibes(prs));
    return root;
  };

  it("counts them as hot in a GitHub-mode repo, so the ceremony pins them", () => {
    expect(hotLinks(consumer(true)).map((l) => l.name)).toEqual(["@heygrady/code-rules"]);
  });

  it("leaves them exempt in a repo without PRs", () => {
    expect(hotLinks(consumer(false))).toEqual([]);
  });
});

describe("pinAll as one batch", () => {
  /** A consumer repo linking rig-core and match-core (from `host()`) by path, with a commit. */
  function linked(withRemote: boolean) {
    const from = host();
    if (withRemote) sh(from, "remote", "add", "origin", "git@github.com:heygrady/rig.git");
    const root = mkdtempSync(join(tmpdir(), "vibes-flow-consumer-"));
    sh(root, "init", "-q", "-b", "main");
    sh(root, "config", "user.email", "t@e");
    sh(root, "config", "user.name", "T");
    write(
      root,
      "pyproject.toml",
      `[project]\nname = "c"\ndependencies = ["rig-core", "match-core"]\n\n[tool.uv.sources]\nrig-core = { path = "${from}/packages/rig-core", editable = true }\nmatch-core = { path = "${from}/packages/match-core", editable = true }\n`,
    );
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore: init");
    const links = ["rig-core", "match-core"].map((name) => ({
      language: "py" as const,
      name,
      dir: join(from, "packages", name),
    }));
    return { root, links };
  }

  it("pins every Python link together and installs once", () => {
    const { root, links } = linked(true);
    const calls: string[] = [];
    pinAll(root, links, (_root, cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      return { status: 0, output: "" };
    });
    expect(calls).toEqual([
      "uv lock --upgrade-package rig-core --upgrade-package match-core",
      "uv sync --inexact",
    ]);
    const toml = readFileSync(join(root, "pyproject.toml"), "utf8");
    expect(toml).toContain("match-core = { git = ");
    expect(toml).toContain('tag = "rig-core@0.2.0"');
    expect(sh(root, "log", "-1", "--format=%s")).toBe("chore(repo): pin rig-core, match-core");
  });

  it("leaves the tree as it was when a pin is refused", () => {
    const { root, links } = linked(false);
    const before = readFileSync(join(root, "pyproject.toml"), "utf8");
    expect(() => pinAll(root, links, () => ({ status: 0, output: "" }))).toThrow(
      /pin-failed.*no remote/,
    );
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).toBe(before);
    expect(sh(root, "status", "--porcelain")).toBe("");
  });

  const nothing = () => ({ status: 0, output: "" });

  it("pins again at a tag released since the last run (a resume)", () => {
    const { root, links } = linked(true);
    pinAll(root, links, nothing);
    const from = join(links[0]!.dir, "../..");
    write(from, "packages/rig-core/NEW", "x");
    sh(from, "add", ".");
    sh(from, "commit", "-q", "-m", "feat: more");
    sh(from, "tag", "rig-core@0.3.0");
    pinAll(root, links, nothing);
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).toContain('tag = "rig-core@0.3.0"');
  });

  it("refuses early when the upstream has unreleased commits in the package", () => {
    const { root, links } = linked(true);
    const from = join(links[0]!.dir, "../..");
    write(from, "packages/rig-core/NEW", "x");
    sh(from, "add", ".");
    sh(from, "commit", "-q", "-m", "feat: more");
    const before = readFileSync(join(root, "pyproject.toml"), "utf8");
    expect(() => pinAll(root, links, nothing)).toThrow(/Release .* first/);
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).toBe(before);
  });

  it("does not count the upstream's own pin and relink edits as unreleased code", () => {
    const { root, links } = linked(true);
    const from = join(links[0]!.dir, "../..");
    const manifest = (src: string) =>
      `[project]\nname = "rig-core"\n\n[tool.uv.sources]\nmatch-core = ${src}\n`;
    write(
      from,
      "packages/rig-core/pyproject.toml",
      manifest('{ path = "../match-core", editable = true }'),
    );
    sh(from, "add", ".");
    sh(from, "commit", "-q", "-m", "feat: manifest");
    sh(from, "tag", "rig-core@0.2.1");
    write(
      from,
      "packages/rig-core/pyproject.toml",
      manifest('{ git = "x", tag = "match-core@0.1.0" }'),
    );
    sh(from, "commit", "-q", "-am", "chore(repo): pin match-core");
    pinAll(root, links, nothing);
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).toContain('tag = "rig-core@0.2.1"');
  });
});
