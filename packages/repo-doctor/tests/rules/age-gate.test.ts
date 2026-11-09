import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkRepo, fixRepo } from "../../src/check.ts";
import { checkAgeGate } from "../../src/rules/index.ts";
import { repo, VIBES_JSON } from "../fixtures.ts";

const YARN = "yarnPath: .yarn/releases/yarn-4.18.1.cjs\n";
const SCOPES = `npmScopes:
  heygrady:
    npmRegistryServer: "https://npm.pkg.github.com"
  friend:
    npmAlwaysAuth: true
    npmRegistryServer: "https://npm.example.com"
  plain:
    npmAlwaysAuth: true
`;
const yml = (root: string) => readFileSync(join(root, ".yarnrc.yml"), "utf8");
const keys = (root: string) => checkAgeGate(root).map((f) => `${f.severity} ${f.key}`);

describe("age-gate", () => {
  it("is silent without a .yarnrc.yml (not a Yarn repo)", () => {
    expect(checkAgeGate(repo({}))).toEqual([]);
  });

  it("errors on each routed scope not exempt, and warns on a missing gate", () => {
    const root = repo({ ".yarnrc.yml": YARN + SCOPES });
    const [exempt, gate] = checkAgeGate(root);
    expect(exempt).toMatchObject({ rule: "age-gate", severity: "error", fixable: true });
    // Ours is what we route: a collaborator's scope too, never a scope with no registry of its own.
    expect(exempt?.message).toContain("@heygrady/*, @friend/*");
    expect(exempt?.message).not.toContain("@plain");
    expect(gate).toMatchObject({ severity: "warning", key: "gate", fixable: true });
    expect(gate?.message).toContain("supply-chain");
  });

  it("is fixed by a bare fix (the error) and --rule age-gate (the gate), then is silent", () => {
    const root = repo({ ".yarnrc.yml": YARN + SCOPES });
    fixRepo(
      root,
      checkAgeGate(root).filter((f) => f.severity === "error"),
    );
    expect(yml(root)).toContain('npmPreapprovedPackages: ["@heygrady/*", "@friend/*"]');
    expect(yml(root)).not.toContain("npmMinimalAgeGate");
    fixRepo(root, checkAgeGate(root));
    expect(yml(root)).toContain("npmMinimalAgeGate: 7d");
    expect(checkAgeGate(root)).toEqual([]);
  });

  it("raises a shorter gate, and keeps a longer one", () => {
    const short = repo({ ".yarnrc.yml": `${YARN}npmMinimalAgeGate: 1440\n` });
    expect(keys(short)).toEqual(["warning gate"]);
    fixRepo(short, checkAgeGate(short));
    expect(yml(short)).toContain("npmMinimalAgeGate: 7d");
    expect(keys(repo({ ".yarnrc.yml": `${YARN}npmMinimalAgeGate: 2w\n` }))).toEqual([]);
  });

  it("drops the gate warning when vibes.json opts out with a reason; the exemption stays", () => {
    const vibes = JSON.stringify({ ...JSON.parse(VIBES_JSON), ageGate: { disabled: "a lab box" } });
    const root = repo({ "vibes.json": vibes, ".yarnrc.yml": YARN + SCOPES });
    expect(keys(root)).toEqual(["error exempt"]);
    fixRepo(root, checkAgeGate(root));
    expect(yml(root)).not.toContain("npmMinimalAgeGate");
    expect(checkRepo(root, { locks: false }).filter((f) => f.rule.startsWith("vibes"))).toEqual([]);
  });

  it("on Yarn before 4.10 only warns, and fix writes nothing Yarn would refuse", () => {
    const old = "yarnPath: .yarn/releases/yarn-4.9.4.cjs\n";
    const root = repo({ ".yarnrc.yml": old + SCOPES });
    const findings = checkAgeGate(root);
    expect(findings).toEqual([expect.objectContaining({ key: "yarn", fixable: false })]);
    expect(findings[0]?.message).toContain("Yarn 4.9.4 predates the age gate");
    fixRepo(root, [{ ...findings[0]!, key: "gate", fixable: true }]);
    expect(yml(root)).toBe(old + SCOPES);
    const pm = repo({
      "package.json": JSON.stringify({ packageManager: "yarn@3.8.1" }),
      ".yarnrc.yml": SCOPES,
    });
    expect(keys(pm)).toEqual(["warning yarn"]);
  });

  it("warns when Dependabot's npm cooldown is shorter or misses a routed scope", () => {
    const dependabot = (cooldown: string) => `version: 2
updates:
  - package-ecosystem: "github-actions"
    directory: "/"
  - package-ecosystem: "npm"
    directory: "/"
${cooldown}`;
    const good = `    cooldown:\n      default-days: 7\n      exclude:\n        - "@heygrady/*"\n`;
    const files = (text: string) => ({
      ".yarnrc.yml": `${YARN}npmMinimalAgeGate: 7d\nnpmScopes:\n  heygrady:\n    npmRegistryServer: "https://npm.pkg.github.com"\nnpmPreapprovedPackages: ["@heygrady/*"]\n`,
      ".github/dependabot.yml": dependabot(text),
    });
    expect(keys(repo(files(good)))).toEqual([]);
    const [warning] = checkAgeGate(repo(files(`    cooldown:\n      default-days: 3\n`)));
    expect(warning).toMatchObject({ severity: "warning", key: "dependabot", fixable: false });
    expect(warning?.message).toContain("default-days 3 (want 7 or more)");
    expect(warning?.message).toContain("exclude lacks @heygrady/*");
    expect(checkAgeGate(repo(files("")))[0]?.message).toContain("default-days unset");
  });
});
