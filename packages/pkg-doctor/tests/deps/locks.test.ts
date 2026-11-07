import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkLocks, type Runner, runOffline } from "../../src/deps/locks.ts";
import { repo } from "../fixtures.ts";

const calls: string[] = [];
const fake =
  (status: number | undefined, output = ""): Runner =>
  (command, args) => {
    calls.push(`${command} ${args.join(" ")}`);
    return { status, output };
  };

describe("checkLocks", () => {
  it("runs each tool only where its lock is, and warns when it fails", () => {
    calls.length = 0;
    expect(checkLocks(repo({}), fake(1))).toEqual([]);
    expect(calls).toEqual([]);
    const root = repo({ "uv.lock": "", "yarn.lock": "" });
    const found = checkLocks(root, fake(1, "➤ YN0028: │ -  dependencies:\nerror: needs update"));
    expect(found.map((f) => f.key)).toEqual(["lock uv", "lock yarn"]);
    expect(calls).toEqual([
      "uv lock --check --offline --no-progress",
      "yarn install --immutable --mode=skip-build",
    ]);
    expect(found[1]?.message).toContain("YN0028");
  });

  it("is quiet when the locks are current or the tool is not installed", () => {
    const root = repo({ "uv.lock": "", "yarn.lock": "" });
    expect(checkLocks(root, fake(0))).toEqual([]);
    expect(checkLocks(root, fake(undefined))).toEqual([]);
  });

  const uv = spawnSync("uv", ["--version"]).status === 0;
  it.skipIf(!uv)("tells a stale uv.lock from a current one, offline (real uv)", () => {
    const root = repo({
      "pyproject.toml":
        '[project]\nname = "demo"\nversion = "0"\nrequires-python = ">=3.12"\ndependencies = []\n',
    });
    spawnSync("uv", ["lock", "--offline", "-q"], { cwd: root });
    expect(checkLocks(root, runOffline)).toEqual([]);
    writeFileSync(
      join(root, "pyproject.toml"),
      '[project]\nname = "demo"\nversion = "1"\nrequires-python = ">=3.12"\ndependencies = []\n',
    );
    expect(checkLocks(root, runOffline).map((f) => f.key)).toEqual(["lock uv"]);
  });
});
