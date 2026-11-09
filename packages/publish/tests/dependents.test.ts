import { describe, expect, it } from "vite-plus/test";
import { cascadeBumps, type Bump, type DependencyNode } from "../src/index.ts";

/** This repo's graph today (each package's workspace: dependencies). */
const REPO: DependencyNode[] = [
  { name: "code-rules", version: "0.3.0", private: false, deps: [] },
  {
    name: "flow",
    version: "0.8.3",
    private: false,
    deps: ["publish", "repo-doctor", "vibes-config"],
  },
  { name: "git-hooks", version: "0.6.0", private: false, deps: ["publish"] },
  {
    name: "pkg-doctor",
    version: "0.14.1",
    private: false,
    deps: ["code-rules", "repo-doctor", "vibes-config"],
  },
  { name: "publish", version: "0.5.1", private: false, deps: ["repo-doctor", "vibes-config"] },
  { name: "repo-doctor", version: "0.6.0", private: false, deps: ["vibes-config"] },
  { name: "vibes-config", version: "0.2.0", private: false, deps: [] },
];

/** The plan as `name bump to [moved deps]`, in the order it would be applied. */
function plan(nodes: readonly DependencyNode[], own: Record<string, Bump>): string[] {
  return [...cascadeBumps(nodes, new Map(Object.entries(own)))].map(
    ([name, c]) =>
      `${name} ${c.bump} ${c.to}${c.moved.length > 0 ? ` [${c.moved.map((m) => `${m.name} ${m.to}`).join(", ")}]` : ""}`,
  );
}

describe("dependent bumps (changesets' updateInternalDependencies: patch)", () => {
  it("patches every dependent of a bumped package, transitively, dependencies first", () => {
    expect(plan(REPO, { "vibes-config": "minor" })).toEqual([
      "vibes-config minor 0.3.0",
      "repo-doctor patch 0.6.1 [vibes-config 0.3.0]",
      "publish patch 0.5.2 [repo-doctor 0.6.1, vibes-config 0.3.0]",
      "flow patch 0.8.4 [publish 0.5.2, repo-doctor 0.6.1, vibes-config 0.3.0]",
      "git-hooks patch 0.6.1 [publish 0.5.2]",
      "pkg-doctor patch 0.14.2 [repo-doctor 0.6.1, vibes-config 0.3.0]",
    ]);
  });

  it("leaves packages that depend on nothing that moved alone", () => {
    expect(plan(REPO, { publish: "minor" })).toEqual([
      "publish minor 0.6.0",
      "flow patch 0.8.4 [publish 0.6.0]",
      "git-hooks patch 0.6.1 [publish 0.6.0]",
    ]);
  });

  it("keeps a dependent's own higher bump and still names the dependency that moved", () => {
    expect(plan(REPO, { publish: "minor", "git-hooks": "minor" })).toEqual([
      "publish minor 0.6.0",
      "flow patch 0.8.4 [publish 0.6.0]",
      "git-hooks minor 0.7.0 [publish 0.6.0]",
    ]);
  });

  it("does not cascade into a private package (it is never installed by version)", () => {
    const nodes: DependencyNode[] = [
      { name: "lib", version: "1.0.0", private: false, deps: [] },
      { name: "app", version: "1.0.0", private: true, deps: ["lib"] },
      { name: "cli", version: "1.0.0", private: false, deps: ["app"] },
    ];
    expect(plan(nodes, { lib: "patch" })).toEqual(["lib patch 1.0.1"]);
  });

  it("takes a first release from 0.0.0 to 0.1.0, as a commit's patch would", () => {
    const nodes: DependencyNode[] = [
      { name: "lib", version: "0.1.0", private: false, deps: [] },
      { name: "cli", version: "0.0.0", private: false, deps: ["lib"] },
    ];
    expect(plan(nodes, { lib: "patch" })).toEqual([
      "lib patch 0.1.1",
      "cli minor 0.1.0 [lib 0.1.1]",
    ]);
  });

  it("survives a dependency cycle", () => {
    const nodes: DependencyNode[] = [
      { name: "a", version: "1.0.0", private: false, deps: ["b"] },
      { name: "b", version: "1.0.0", private: false, deps: ["a"] },
    ];
    expect(plan(nodes, { a: "minor" })).toEqual([
      "b patch 1.0.1 [a 1.1.0]",
      "a minor 1.1.0 [b 1.0.1]",
    ]);
  });

  it("plans nothing when nothing bumps", () => {
    expect(plan(REPO, {})).toEqual([]);
  });
});
