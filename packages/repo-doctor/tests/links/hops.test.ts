import { realpathSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { findHops } from "../../src/links/index.ts";
import { checkLinks } from "../../src/rules/links.ts";
import { repo } from "../fixtures.ts";
import { git } from "./hosts.ts";

/** A git repo with the given files, its real path (hops are reported resolved). */
function gitRepo(files: Record<string, string>): string {
  const root = repo(files);
  git(root, "init", "-q", "-b", "main");
  return realpathSync(root);
}

const pyproject = (name: string, deps: string[], sources = "") =>
  `[project]\nname = "${name}"\ndependencies = ${JSON.stringify(deps)}\n${sources ? `\n[tool.uv.sources]\n${sources}\n` : ""}`;

/**
 * Python: consumer -> rig-core (repo a) -> match-core (repo b, a path source in rig-core's
 * pyproject) -> deep (repo c, through b's workspace sibling `core`, sourced at b's root).
 */
function pyChain() {
  const c = gitRepo({ "packages/deep/pyproject.toml": pyproject("deep", []) });
  const b = gitRepo({
    "pyproject.toml": `[tool.uv.workspace]\nmembers = ["packages/match-core", "packages/core"]\n\n[tool.uv.sources]\ncore = { workspace = true }\ndeep = { path = "${c}/packages/deep" }\n`,
    "packages/match-core/pyproject.toml": pyproject("match_core", ["core"]),
    "packages/core/pyproject.toml": pyproject("core", ["deep"]),
  });
  const a = gitRepo({
    "packages/rig-core/pyproject.toml": pyproject(
      "rig-core",
      ["match-core"],
      `match-core = { path = "${b}/packages/match-core", editable = true }`,
    ),
  });
  const consumer = gitRepo({
    "pyproject.toml": `[tool.uv.sources]\nrig-core = { path = "${a}/packages/rig-core", editable = true }\n`,
  });
  return { a, b, c, consumer };
}

describe("findHops", () => {
  it("follows a linked Python package's own path sources, hop by hop, with the path that led there", () => {
    const { a, b, c, consumer } = pyChain();
    expect(findHops(consumer, "/std")).toEqual([
      {
        language: "py",
        name: "match-core",
        target: `${b}/packages/match-core`,
        repo: a,
        manifest: "packages/rig-core/pyproject.toml",
        via: ["rig-core"],
      },
      {
        language: "py",
        name: "deep",
        target: `${c}/packages/deep`,
        repo: b,
        manifest: "pyproject.toml",
        via: ["rig-core", "match-core"],
      },
    ]);
  });

  it("lists a package once, and not at all when the consumer links it itself", () => {
    const { a, b, consumer } = pyChain();
    const both = gitRepo({
      "pyproject.toml": `[tool.uv.sources]\nrig-core = { path = "${a}/packages/rig-core" }\nmatch-core = { path = "${b}/packages/match-core" }\n`,
    });
    expect(findHops(both, "/std").map((h) => `${h.name} via ${h.via.join(">")}`)).toEqual([
      "deep via match-core",
    ]);
    expect(findHops(consumer, "/std").map((h) => h.name)).toEqual(["match-core", "deep"]);
  });

  it("follows a TS link to the host's portals that it installs, not the host's dev tooling", () => {
    const b = gitRepo({ "packages/util/package.json": JSON.stringify({ name: "@x/util" }) });
    const a = gitRepo({
      "package.json": JSON.stringify({
        name: "a",
        resolutions: {
          "@x/util": `portal:${b}/packages/util`,
          "@x/lint": `portal:${b}/packages/lint`,
        },
      }),
      "packages/doctor/package.json": JSON.stringify({
        name: "@x/doctor",
        dependencies: { "@x/util": "*" },
        devDependencies: { "@x/lint": "*" },
      }),
    });
    const consumer = gitRepo({
      "package.json": JSON.stringify({
        resolutions: { "@x/doctor": `portal:${a}/packages/doctor` },
      }),
    });
    expect(findHops(consumer, "/std")).toEqual([
      {
        language: "ts",
        name: "@x/util",
        target: `${b}/packages/util`,
        repo: a,
        manifest: "package.json",
        via: ["@x/doctor"],
      },
    ]);
  });
});

describe("cross-repo-link, a hop", () => {
  it("warns once per hop, naming the path and the pin that removes it", () => {
    const { a, consumer } = pyChain();
    const hops = checkLinks(consumer, "/std").filter((f) => f.key?.startsWith("hop "));
    expect(hops.map((f) => `${f.severity} ${f.key}`)).toEqual([
      "warning hop match-core",
      "warning hop deep",
    ]);
    expect(hops[1]?.message).toContain("through rig-core > match-core");
    expect(hops[0]?.message).toContain(`its packages/rig-core/pyproject.toml in ${a}`);
    expect(hops[0]?.message).toContain("repo-doctor pin rig-core");
  });
});
