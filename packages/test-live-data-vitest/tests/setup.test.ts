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
    `[tool.pytest.ini_options]\nlive_data_roots = [\n  "live",  # the store\n  "link",\n  "$LIVE_DATA_UNSET_VAR/x",\n]\nlive_data_baseline = "baseline.txt"\n`,
  );
  writeFileSync(
    join(repo, "baseline.txt"),
    "# burning down\ntests/base.test.ts > baselined, clean now\ntests/base.test.ts > baselined, still reads\n",
  );
  writeFileSync(
    join(repo, "vitest.config.mjs"),
    `export default { test: { globals: true, include: ["tests/**/*_test.ts", "tests/**/*.test.ts"], setupFiles: [${JSON.stringify(setup)}], tags: [{ name: "live_data" }] } };`,
  );
  const out = join(repo, "report.json");
  const run = spawnSync(
    process.execPath,
    [vitest, "run", "--config", "vitest.config.mjs", "--reporter=json", `--outputFile=${out}`],
    { cwd: repo, encoding: "utf8", env: { ...process.env, LIVE_DATA_UNSET_VAR: "" } },
  );
  stderr = run.stderr;
  const report = JSON.parse(readFileSync(out, "utf8")) as Report;
  results = new Map();
  for (const file of report.testResults)
    for (const t of file.assertionResults)
      results.set(t.fullName, { status: t.status, message: t.failureMessages.join("\n") });
});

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
