import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { main } from "../../src/main.ts";
import { RULESET, rulesetFor } from "../../src/gh/protect.ts";
import { tempDir } from "../temp.ts";

let dir: string;
const saved = { cwd: process.cwd(), path: process.env.PATH };

/**
 * A stub `gh` on PATH: lists the repo's rulesets from FAKE_LIST, serves ruleset 7 from FAKE_BODY,
 * and logs every write (argv, then stdin) to gh.log.
 */
function setup(): void {
  dir = tempDir("gh-protect-");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh
case "$*" in
  "api repos/o/r/rulesets") echo "$FAKE_LIST"; exit 0;;
  "api repos/o/r/rulesets/7") echo "$FAKE_BODY"; exit 0;;
  "api -X POST repos/o/r/rulesets --input -"|"api -X PUT repos/o/r/rulesets/7 --input -")
    echo "gh $*" >> "${dir}/gh.log"; cat >> "${dir}/gh.log"; echo >> "${dir}/gh.log"; exit 0;;
esac
exit 1
`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  mkdirSync(join(dir, "repo"));
  process.env.PATH = `${bin}:${saved.path}`;
  process.chdir(join(dir, "repo"));
}

async function run(...argv: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const code = await main(argv);
  return { code, out: out.join("\n") };
}

const writes = (): string =>
  existsSync(join(dir, "gh.log")) ? readFileSync(join(dir, "gh.log"), "utf8") : "";

beforeEach(setup);
afterEach(() => {
  vi.restoreAllMocks();
  process.chdir(saved.cwd);
  process.env.PATH = saved.path;
  delete process.env.FAKE_LIST;
  delete process.env.FAKE_BODY;
});

describe("repo-doctor gh protect", () => {
  it("dry run on a repo without the ruleset says missing and writes nothing", async () => {
    process.env.FAKE_LIST = "[]";
    const done = await run("gh", "protect", "o/r");
    expect(done.code).toBe(1);
    expect(done.out).toContain("missing");
    expect(writes()).toBe("");
  });

  it("--apply creates it with a POST whose body is the ruleset, no bypass actors", async () => {
    process.env.FAKE_LIST = "[]";
    const done = await run("gh", "protect", "o/r", "--apply");
    expect(done.code).toBe(0);
    expect(done.out).toContain("created");
    const [cmd, body] = writes().trim().split("\n");
    expect(cmd).toBe("gh api -X POST repos/o/r/rulesets --input -");
    const sent = JSON.parse(body ?? "{}");
    expect(sent).toEqual(RULESET);
    expect(sent.bypass_actors).toEqual([]);
    expect(sent.conditions.ref_name.include).toEqual(["~DEFAULT_BRANCH"]);
  });

  it("is idempotent: a matching ruleset is left alone, even with --apply", async () => {
    process.env.FAKE_LIST = '[{"id":7,"name":"main by PR only"}]';
    process.env.FAKE_BODY = JSON.stringify({ id: 7, ...RULESET });
    const done = await run("gh", "protect", "o/r", "--apply");
    expect(done.code).toBe(0);
    expect(done.out).toContain("nothing to do");
    expect(writes()).toBe("");
  });

  it("updates, never duplicates, a same-named ruleset that differs", async () => {
    process.env.FAKE_LIST = '[{"id":7,"name":"main by PR only"}]';
    process.env.FAKE_BODY = JSON.stringify({
      id: 7,
      ...RULESET,
      rules: [{ type: "deletion" }],
      bypass_actors: [{ actor_id: 5, actor_type: "RepositoryRole" }],
    });
    const dry = await run("gh", "protect", "o/r");
    expect(dry.code).toBe(1);
    expect(dry.out).toContain("differs");
    expect(dry.out).toContain("has bypass actors");
    expect(writes()).toBe("");
    const done = await run("gh", "protect", "o/r", "--apply");
    expect(done.code).toBe(0);
    expect(done.out).toContain("updated");
    expect(writes()).toContain("gh api -X PUT repos/o/r/rulesets/7 --input -");
    expect(writes()).not.toContain("POST");
  });

  it("reports an unreadable API as a failure, not a crash", async () => {
    const done = await run("gh", "protect", "x/y");
    expect(done.code).toBe(1);
    expect(done.out).toContain("cannot read");
  });

  /** The working folder: GitHub mode, ci.yml's check-test job, and release.yml as given. */
  function githubMode(release: string): void {
    const repo = join(dir, "repo");
    mkdirSync(join(repo, ".github/workflows"), { recursive: true });
    writeFileSync(
      join(repo, "vibes.json"),
      JSON.stringify({
        kind: "library",
        visibility: "private",
        publish: { strategy: "tags", prs: true },
        environments: {},
      }),
    );
    writeFileSync(
      join(repo, ".github/workflows/ci.yml"),
      "on:\n  pull_request:\njobs:\n  check-test:\n    runs-on: ubuntu-latest\n",
    );
    writeFileSync(join(repo, ".github/workflows/release.yml"), release);
  }

  const APP_RELEASE =
    "on:\n  push:\njobs:\n  release:\n    steps:\n      - uses: actions/create-github-app-token@v3\n        id: app-token\n      - run: yarn vibes-publish ci\n";
  const PLAIN_RELEASE =
    "on:\n  push:\njobs:\n  release:\n    steps:\n      # actions/create-github-app-token@v3 one day\n      - run: yarn vibes-publish ci\n";
  const sent = () => JSON.parse(writes().trim().split("\n")[1] ?? "{}");

  it("requires check-test when the release workflow mints the App token", async () => {
    githubMode(APP_RELEASE);
    process.env.FAKE_LIST = "[]";
    const done = await run("gh", "protect", "o/r", "--apply");
    expect(done.code).toBe(0);
    expect(done.out).toContain("requiring check-test");
    expect(sent()).toEqual(rulesetFor(["check-test"]));
    expect(sent().rules).toContainEqual({
      type: "required_status_checks",
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: [{ context: "check-test" }],
      },
    });
    expect(sent().bypass_actors).toEqual([]);
  });

  it("adds check-test to a ruleset without it, and leaves one that has it", async () => {
    githubMode(APP_RELEASE);
    process.env.FAKE_LIST = '[{"id":7,"name":"main by PR only"}]';
    process.env.FAKE_BODY = JSON.stringify({ id: 7, ...RULESET });
    const dry = await run("gh", "protect", "o/r");
    expect(dry.code).toBe(1);
    expect(dry.out).toContain("required checks are none, want check-test");
    expect(writes()).toBe("");
    expect((await run("gh", "protect", "o/r", "--apply")).code).toBe(0);
    expect(writes()).toContain("gh api -X PUT repos/o/r/rulesets/7 --input -");
    expect(sent()).toEqual(rulesetFor(["check-test"]));
    process.env.FAKE_BODY = JSON.stringify({ id: 7, ...rulesetFor(["check-test"]) });
    expect((await run("gh", "protect", "o/r", "--apply")).out).toContain("nothing to do");
  });

  it("requires check-test in GitHub mode on GITHUB_TOKEN too: no version PR to block", async () => {
    githubMode(PLAIN_RELEASE);
    process.env.FAKE_LIST = "[]";
    expect((await run("gh", "protect", "o/r", "--apply")).code).toBe(0);
    expect(sent()).toEqual(rulesetFor(["check-test"]));
  });

  it("requires none while a changesets/action version PR is opened with GITHUB_TOKEN, and removes one", async () => {
    githubMode("on:\n  push:\njobs:\n  release:\n    steps:\n      - uses: changesets/action@v1\n");
    process.env.FAKE_LIST = '[{"id":7,"name":"main by PR only"}]';
    process.env.FAKE_BODY = JSON.stringify({ id: 7, ...rulesetFor(["check-test"]) });
    const dry = await run("gh", "protect", "o/r");
    expect(dry.code).toBe(1);
    expect(dry.out).toContain("no required check: the version PR is opened with GITHUB_TOKEN");
    expect(dry.out).toContain("required_status_checks");
    expect(writes()).toBe("");
    expect((await run("gh", "protect", "o/r", "--apply")).code).toBe(0);
    expect(sent()).toEqual(RULESET);
  });
});
