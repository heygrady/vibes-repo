import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { tempDir } from "./temp.ts";

// One inner Vitest run over a small consumer repo, wired as a repo wires the guard (the Python
// plugin's tests do the same with an inner pytest): the cases below read its JSON report.
const setup = fileURLToPath(new URL("../src/setup.ts", import.meta.url));
const vitePlus = createRequire(import.meta.url).resolve("vite-plus/package.json");
const vitest = join(dirname(createRequire(vitePlus).resolve("vitest/package.json")), "vitest.mjs");

const CASES: Record<string, string> = {
  "tests/read.test.ts": `
import { existsSync, readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
test("named readFileSync", () => { readFileSync("live/a.txt"); });
test("promises readdir", async () => { await readdir(process.cwd() + "/live"); });
test("swallowed", () => { try { existsSync("live/a.txt"); } catch {} });
test("sqlite", () => { new DatabaseSync("live/db.sqlite"); });
test("link target", () => { readFileSync("target/b.txt"); });
test("outside the roots", () => { readFileSync("pyproject.toml"); });
describe("suite", () => {
  test("live_data outside slow", { tags: ["live_data"] }, () => {});
});`,
  "tests/real.slow_test.ts": `
import { readFileSync } from "node:fs";
test("slow and live_data", { tags: ["live_data"] }, () => { readFileSync("live/a.txt"); });
test("slow alone", () => { readFileSync("live/a.txt"); });`,
  "tests/spawn.test.ts": `
import { execFileSync, spawn, exec } from "node:child_process";
import childProcess from "node:child_process";
test("named execFileSync", () => { execFileSync("true"); });
test("default spawn", () => { childProcess.spawnSync("true"); });
test("callback exec", () => { exec("true"); });
test("spawn swallowed", () => { try { spawn("true"); } catch {} });
test("baselined spawn", () => { execFileSync("true"); });
test("baselined, no spawn now", () => {});`,
  "tests/spawn.slow.test.ts": `
import { execFileSync } from "node:child_process";
test("slow spawn", () => { execFileSync("true"); });`,
  "tests/base.test.ts": `
import { readFileSync } from "node:fs";
test("baselined, clean now", () => {});
test("baselined, still reads", () => { readFileSync("live/a.txt"); });`,
};

interface Report {
  testResults: {
    name: string;
    assertionResults: { fullName: string; status: string; failureMessages: string[] }[];
  }[];
}

let results: Map<string, { status: string; message: string }>;
let stderr: string;

beforeAll(() => {
  const repo = tempDir("live-data-vitest-");
  for (const [path, body] of Object.entries(CASES)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), body);
  }
  mkdirSync(join(repo, "live"));
  writeFileSync(join(repo, "live/a.txt"), "live");
  mkdirSync(join(repo, "target"));
  writeFileSync(join(repo, "target/b.txt"), "behind a link");
  symlinkSync("target", join(repo, "link"));
  writeFileSync(
    join(repo, "pyproject.toml"),
    `[tool.pytest.ini_options]\nlive_data_roots = [\n  "live",  # the store\n  "link",\n  "$LIVE_DATA_UNSET_VAR/x",\n]\nlive_data_baseline = "baseline.txt"\nprocess_baseline = "process-baseline.txt"\n`,
  );
  writeFileSync(
    join(repo, "baseline.txt"),
    "# burning down\ntests/base.test.ts > baselined, clean now\ntests/base.test.ts > baselined, still reads\n",
  );
  writeFileSync(
    join(repo, "process-baseline.txt"),
    "tests/spawn.test.ts > baselined spawn\ntests/spawn.test.ts > baselined, no spawn now\n",
  );
  writeFileSync(
    join(repo, "vitest.config.mjs"),
    `export default { test: { globals: true, include: ["tests/**/*_test.ts", "tests/**/*.test.ts"], setupFiles: [${JSON.stringify(setup)}], tags: [{ name: "live_data" }] } };`,
  );
  ({ results, stderr } = runInner(repo, {}));
  ({ results: switchedOff } = runInner(repo, { VIBES_TEST_PROCESS_GUARD: "0" }));
});

let switchedOff: Map<string, { status: string; message: string }>;

function runInner(repo: string, env: Record<string, string>) {
  const out = join(repo, "report.json");
  const run = spawnSync(
    process.execPath,
    [vitest, "run", "--config", "vitest.config.mjs", "--reporter=json", `--outputFile=${out}`],
    {
      cwd: repo,
      encoding: "utf8",
      env: { ...process.env, VIBES_TEST_PROCESS_GUARD: "", LIVE_DATA_UNSET_VAR: "", ...env },
    },
  );
  const report = JSON.parse(readFileSync(out, "utf8")) as Report;
  const found = new Map<string, { status: string; message: string }>();
  for (const file of report.testResults)
    for (const t of file.assertionResults)
      found.set(t.fullName, { status: t.status, message: t.failureMessages.join("\n") });
  return { results: found, stderr: run.stderr };
}

describe("a fast test", () => {
  it.each([
    ["named readFileSync", 'fs.readFileSync("live/a.txt")'],
    ["promises readdir", "fs/promises.readdir("],
    ["sqlite", 'sqlite.DatabaseSync("live/db.sqlite")'],
    ["link target", 'fs.readFileSync("target/b.txt")'],
  ])("fails on %s under a root, naming the test and the path", (name, call) => {
    const r = results.get(name)!;
    expect(r.status).toBe("failed");
    expect(r.message).toContain(`tests/read.test.ts > ${name} called ${call}`);
  });

  it("fails even when the code swallows the error", () => {
    expect(results.get("swallowed")!.message).toContain("the error was swallowed");
  });

  it("passes when it reads outside the roots", () => {
    expect(results.get("outside the roots")!.status).toBe("passed");
  });

  it("may not opt out with live_data outside the slow tier", () => {
    const r = results.get("suite live_data outside slow")!;
    expect(r.status).toBe("failed");
    expect(r.message).toContain("live_data is only allowed in the slow tier");
  });
});

describe("the slow tier", () => {
  it("reads live data when tagged live_data", () => {
    expect(results.get("slow and live_data")!.status).toBe("passed");
  });

  it("is still guarded without the tag", () => {
    expect(results.get("slow alone")!.status).toBe("failed");
  });
});

describe("the baseline", () => {
  it("lets a listed test read, and names one that no longer does", () => {
    expect(results.get("baselined, still reads")!.status).toBe("passed");
    expect(stderr).toContain("remove from baseline.txt: tests/base.test.ts > baselined, clean now");
    expect(stderr).not.toContain("> baselined, still reads");
  });
});

describe("a fast test that starts a process", () => {
  it.each([
    ["named execFileSync", 'child_process.execFileSync("true")'],
    ["default spawn", 'child_process.spawnSync("true")'],
    ["callback exec", 'child_process.exec("true")'],
  ])("fails on %s, naming the test and the call", (name, call) => {
    const r = results.get(name)!;
    expect(r.status).toBe("failed");
    expect(r.message).toContain(`tests/spawn.test.ts > ${name} started a process: ${call}`);
  });

  it("fails even when the code swallows the error", () => {
    expect(results.get("spawn swallowed")!.message).toContain("the error was swallowed");
  });

  it("is exempt in the slow tier", () => {
    expect(results.get("slow spawn")!.status).toBe("passed");
  });

  it("runs when baselined, and a stale entry is named", () => {
    expect(results.get("baselined spawn")!.status).toBe("passed");
    expect(stderr).toContain(
      "remove from process-baseline.txt: tests/spawn.test.ts > baselined, no spawn now",
    );
  });

  it("runs when the environment switches the process part off, live data still guarded", () => {
    expect(switchedOff.get("named execFileSync")!.status).toBe("passed");
    expect(switchedOff.get("named readFileSync")!.status).toBe("failed");
  });
});
