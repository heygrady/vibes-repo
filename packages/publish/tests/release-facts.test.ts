import { describe, expect, it } from "vite-plus/test";
import { MAIN, publishInvocation } from "../src/index.ts";
import { decideFacts, type ReleaseInputs } from "../src/release-facts.ts";
import type { VibesConfig } from "@heygrady/vibes-config";

function config(publish: object = { strategy: "tags" }, extra: object = {}): VibesConfig {
  return {
    kind: "workbench",
    visibility: "private",
    publish,
    environments: { local: {} },
    ...extra,
  } as VibesConfig;
}

const base: ReleaseInputs = {
  branch: MAIN,
  config: config(),
  remoteExists: true,
  workflows: false,
  scripts: {},
  push: undefined,
  vars: {},
};

const decide = (over: Partial<ReleaseInputs>) => decideFacts({ ...base, ...over });
const no = (reason: string) => ({ run: false, reason });

describe("the github gate", () => {
  const cases: [string, Partial<ReleaseInputs>, unknown][] = [
    [
      "opted out, even with --push",
      { config: config({ strategy: "tags", remote: "none" }), push: true },
      no("vibes.json publish.remote is none: this repo opted out of GitHub"),
    ],
    ["no remote in git", { remoteExists: false }, no("no upstream (git remote origin is not set)")],
    [
      "names the configured remote",
      { remoteExists: false, config: config({ strategy: "tags", remote: "up" }) },
      no("no upstream (git remote up is not set)"),
    ],
    ["--no-push wins over vibes.json", { push: false }, no("--no-push")],
    [
      "no vibes.json, no --push",
      { config: undefined },
      no("no vibes.json: no push without --push"),
    ],
    ["no vibes.json, --push", { config: undefined, push: true }, { run: true }],
    ["vibes.json defaults to pushing", {}, { run: true }],
    [
      "publish.push false",
      { config: config({ strategy: "tags", push: false }) },
      no("vibes.json publish.push is false"),
    ],
    [
      "--push beats publish.push false",
      { config: config({ strategy: "tags", push: false }), push: true },
      { run: true },
    ],
  ];
  it.each(cases)("%s", (_name, over, gate) => {
    expect(decide(over).github).toEqual(gate);
  });
});

describe("viaPr", () => {
  const prs = config({ strategy: "tags", prs: true });
  it.each([
    ["a branch in a PR repo with an upstream", { branch: "feat/a", config: prs }, true],
    ["main", { config: prs }, false],
    ["a repo without prs", { branch: "feat/a" }, false],
    ["no upstream", { branch: "feat/a", config: prs, remoteExists: false }, false],
  ] as [string, Partial<ReleaseInputs>, boolean][])("%s: %s", (_n, over, want) => {
    expect(decide(over).viaPr).toBe(want);
  });
});

describe("the registry gate", () => {
  const registry = config({ strategy: "registry" });
  const dest = { "release:destinations": "x" };
  it.each([
    [
      "needs GitHub",
      { remoteExists: false, config: registry, scripts: dest },
      no("the registry needs GitHub (no upstream (git remote origin is not set))"),
    ],
    ["strategy tags", { scripts: dest }, no("publish.strategy is tags")],
    ["native topological publish without custom script", { config: registry }, { run: true }],
    ["custom release:destinations hook", { config: registry, scripts: dest }, { run: true }],
  ] as [string, Partial<ReleaseInputs>, unknown][])("%s", (_n, over, gate) => {
    expect(decide(over).registry).toEqual(gate);
  });

  it("builds topological native publish args by default, with optional provenance or custom script", () => {
    expect(publishInvocation({ customScript: false, provenance: false })).toEqual({
      args: [
        "workspaces",
        "foreach",
        "-Apt",
        "--no-private",
        "npm",
        "publish",
        "--tolerate-republish",
      ],
      label: "topological npm publish",
    });
    expect(publishInvocation({ customScript: false, provenance: true })).toEqual({
      args: [
        "workspaces",
        "foreach",
        "-Apt",
        "--no-private",
        "npm",
        "publish",
        "--tolerate-republish",
        "--provenance",
      ],
      label: "topological npm publish (--provenance)",
    });
    expect(publishInvocation({ customScript: true, provenance: true })).toEqual({
      args: ["release:destinations"],
      label: "release:destinations",
    });
  });
});

describe("the other facts", () => {
  it("build follows the root build script", () => {
    expect(decide({}).build).toEqual(no("no root build script"));
    expect(decide({ scripts: { build: "vp build" } }).build).toEqual({ run: true });
  });

  it.each([
    ["nothing set", {}, false],
    ["GITHUB_ACTIONS", { GITHUB_ACTIONS: "true" }, true],
    ["CI", { CI: "1" }, true],
    ["CI 0", { CI: "0" }, false],
    ["CI false", { CI: "false" }, false],
    ["CI empty", { CI: "" }, false],
    ["VIBES_ENV ci", { VIBES_ENV: "ci:web" }, true],
    ["VIBES_ENV local", { VIBES_ENV: "local:ci" }, false],
  ] as [string, Record<string, string>, boolean][])("inCi: %s", (_n, vars, want) => {
    expect(decide({ vars }).inCi).toBe(want);
  });

  it("lists apps with a host, skipping none; the remote defaults to origin", () => {
    const facts = decide({
      config: config(
        { strategy: "tags" },
        { apps: { "apps/www": { host: "firebase" }, "apps/lab": { host: "none" } } },
      ),
    });
    expect(facts.apps).toEqual(["apps/www -> firebase"]);
    expect(facts.remote).toBe("origin");
    expect(decide({ config: undefined }).apps).toEqual([]);
  });

  it("passes the branch and workflows through", () => {
    expect(decide({ branch: "feat/a", workflows: true })).toMatchObject({
      branch: "feat/a",
      workflows: true,
    });
  });
});
