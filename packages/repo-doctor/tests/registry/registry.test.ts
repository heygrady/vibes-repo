import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { checkHomeSecrets, checkRegistryConfig } from "../../src/gh/home.ts";
import { main } from "../../src/main.ts";
import { gateDays, registryDrift, runRegistry } from "../../src/registry/index.ts";
import { home } from "../fixtures.ts";

const SECRET = "ghp_supersecretvalue123";
const text = (dir: string, name: string) => readFileSync(join(dir, name), "utf8");

/** A Yarn-only setup like the owner's before the move: a literal npmjs token, nothing for npm. */
const YARN_ONLY = `# mine
npmRegistries:
  "https://registry.yarnpkg.com":
    npmAuthToken: "\${NPMJS_TOKEN:-}"
  "https://npm.pkg.github.com/":
    npmAuthToken: "\${GITHUB_PACKAGES_TOKEN:-}"
`;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("repo-doctor registry", () => {
  it("only looks by default: lists the settings it would write and writes nothing", () => {
    const dir = home({ ".yarnrc.yml": YARN_ONLY });
    const { lines, changed } = runRegistry(dir, false);
    expect(changed).toBe(2);
    expect(lines.join("\n")).toContain("~/.npmrc: would set 4");
    expect(lines.join("\n")).toContain("min-release-age-exclude[]=@heygrady/*");
    expect(text(dir, ".yarnrc.yml")).toBe(YARN_ONLY);
  });

  it("writes both files from one policy, keeps what else is there, and is idempotent", () => {
    const dir = home({ ".yarnrc.yml": YARN_ONLY });
    runRegistry(dir, true);
    const yarn = text(dir, ".yarnrc.yml");
    expect(yarn).toContain('"https://registry.yarnpkg.com":\n    npmAuthToken: "${NPMJS_TOKEN:-}"');
    expect(yarn).toContain(
      'npmScopes:\n  heygrady:\n    npmRegistryServer: "https://npm.pkg.github.com"',
    );
    expect(yarn).toContain('npmMinimalAgeGate: "7d"');
    expect(yarn).toContain('npmPreapprovedPackages: ["@heygrady/*"]');
    expect(text(dir, ".npmrc")).toBe(
      [
        "@heygrady:registry=https://npm.pkg.github.com",
        "//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}",
        "min-release-age=7",
        "min-release-age-exclude[]=@heygrady/*",
        "",
      ].join("\n"),
    );
    expect(statSync(join(dir, ".npmrc")).mode & 0o777).toBe(0o600);
    expect(runRegistry(dir, true).changed).toBe(0);
    expect(registryDrift(dir)).toEqual([]);
  });

  it("exempts every scope each file routes to its own registry, a collaborator's too", () => {
    const dir = home({
      ".yarnrc.yml": `npmScopes:\n  friend:\n    npmRegistryServer: "https://npm.example.com"\n`,
      ".npmrc": "@friend:registry=https://npm.example.com\n",
    });
    expect(registryDrift(dir)).toContain("not exempt: ~/.yarnrc.yml routes @friend/*");
    expect(registryDrift(dir)).toContain("not exempt: ~/.npmrc routes @friend/*");
    runRegistry(dir, true);
    expect(text(dir, ".yarnrc.yml")).toContain(
      'npmPreapprovedPackages: ["@friend/*", "@heygrady/*"]',
    );
    expect(text(dir, ".npmrc")).toContain("min-release-age-exclude[]=@friend/*");
    expect(text(dir, ".npmrc")).toContain("min-release-age-exclude[]=@heygrady/*");
    expect(registryDrift(dir)).toEqual([]);
  });

  it("never overwrites or prints a literal token: it is kept, with the ceremony named", () => {
    const dir = home({ ".npmrc": `//npm.pkg.github.com/:_authToken=${SECRET}\n` });
    const out = runRegistry(dir, true).lines.join("\n");
    expect(out).toContain("holds a literal token: kept");
    expect(out).not.toContain(SECRET);
    expect(text(dir, ".npmrc")).toContain(`_authToken=${SECRET}`);
  });

  it("runs from the command line against $HOME, dry run unless --apply", async () => {
    const dir = home({});
    vi.stubEnv("HOME", dir);
    const out: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
    expect(await main(["registry"])).toBe(0);
    expect(out.join("\n")).toContain("run again with --apply");
    expect(await main(["registry", "--apply"])).toBe(0);
    expect(text(dir, ".npmrc")).toContain("min-release-age=7");
    vi.unstubAllEnvs();
  });
});

describe("the machine rows of the gh doctor", () => {
  it("warn on a literal token by file, line and key, never the value", () => {
    const dir = home({
      ".yarnrc.yml": `npmRegistries:\n  "https://npm.pkg.github.com/":\n    npmAuthToken: ${SECRET}\n`,
    });
    const row = checkHomeSecrets(dir);
    expect(row).toMatchObject({ status: "warn" });
    expect(row.detail).toBe("~/.yarnrc.yml holds a literal token (line 3 npmAuthToken)");
    expect(JSON.stringify(row)).not.toContain(SECRET);
  });

  it("add world-readable, and the chmod, when others can read a file that holds one", () => {
    const dir = home({ ".npmrc": [`//registry.npmjs.org/:_authToken=${SECRET}\n`, 0o644] });
    const row = checkHomeSecrets(dir);
    expect(row.detail).toContain("is world-readable (644)");
    expect(row.fix).toMatch(/^chmod 600 ~\/\.npmrc; then move each to the keychain/);
    expect(JSON.stringify(row)).not.toContain(SECRET);
  });

  it("are ok for files that name their tokens", () => {
    expect(checkHomeSecrets(home({}, true)).status).toBe("ok");
    expect(checkRegistryConfig(home({}, true)).status).toBe("ok");
  });

  it("warn when the two clients disagree, setting by setting", () => {
    const dir = home({ ".yarnrc.yml": `${YARN_ONLY}npmMinimalAgeGate: 10080\n` });
    // Neither routes the scope nor exempts it, so those agree; the token and the gate do not.
    expect(registryDrift(dir)).toEqual([
      "token: ~/.yarnrc.yml GITHUB_PACKAGES_TOKEN, ~/.npmrc none",
      "age gate: ~/.yarnrc.yml 7 days, ~/.npmrc unset",
    ]);
    expect(checkRegistryConfig(dir)).toMatchObject({
      status: "warn",
      fix: "repo-doctor registry --apply",
    });
  });

  it("read Yarn's age gate as minutes or a duration", () => {
    expect([gateDays("10080"), gateDays("7d"), gateDays("1w"), gateDays(undefined)]).toEqual([
      7,
      7,
      7,
      undefined,
    ]);
  });
});
