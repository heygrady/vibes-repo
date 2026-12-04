import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { install } from "../src/install.ts";
import { prePush } from "../src/pre-push.ts";
import { tempRepo } from "./fixtures.ts";

const BIN = join(import.meta.dirname, "../src/cli.ts");
const SHA = "a".repeat(40);
const line = (remote: string, sha = SHA) => `refs/heads/x ${sha} ${remote} ${"b".repeat(40)}\n`;

describe("prePush", () => {
  it("refuses a push to a protected branch, naming the PR fix", () => {
    const out = prePush(line("refs/heads/main"), ["main"]);
    expect(out.exitCode).toBe(1);
    expect(out.lines[0]).toContain("gh pr");
  });

  it("refuses deleting a protected branch", () => {
    expect(prePush(line("refs/heads/main", "0".repeat(40)), ["main"]).exitCode).toBe(1);
  });

  it("lets the first push create a protected branch the remote does not have yet", () => {
    const create = `refs/heads/main ${SHA} refs/heads/main ${"0".repeat(40)}\n`;
    const out = prePush(create, ["main"]);
    expect(out.exitCode).toBe(0);
    expect(out.lines[0]).toContain("gh protect");
    const both = create + line("refs/heads/main");
    expect(prePush(both, ["main"]).exitCode).toBe(1);
  });

  it("lets other branches and tags through", () => {
    expect(prePush(line("refs/heads/feat/x"), ["main"]).exitCode).toBe(0);
    expect(prePush(line("refs/tags/main"), ["main"]).exitCode).toBe(0);
  });

  it("an explicit empty list opts out and says so once, only for a push to main", () => {
    const out = prePush(line("refs/heads/main") + line("refs/heads/main"), []);
    expect(out.exitCode).toBe(0);
    expect(out.lines).toHaveLength(1);
    expect(out.lines[0]).toContain("opted out");
    expect(prePush(line("refs/heads/feat/x"), [])).toEqual({ lines: [], exitCode: 0 });
  });
});

describe("pre-push as a program", () => {
  it("reads git's stdin and the repo's vibes-hooks.json, and installs as a hook", () => {
    const root = tempRepo();
    install(root);
    const run = (input: string) =>
      spawnSync(process.execPath, [BIN, "pre-push", "origin", "url"], {
        cwd: root,
        input,
        encoding: "utf8",
      }).status;
    expect(run(line("refs/heads/main"))).toBe(1); // no config: main is protected by default
    writeFileSync(join(root, "vibes-hooks.json"), '{"protectedBranches":["main","release"]}');
    expect(run(line("refs/heads/release"))).toBe(1);
    writeFileSync(join(root, "vibes-hooks.json"), '{"protectedBranches":[]}');
    expect(run(line("refs/heads/main"))).toBe(0); // explicit opt-out
    writeFileSync(join(root, "vibes-hooks.json"), '{"protectedBranches":["main"]}');
    expect(run(line("refs/heads/main"))).toBe(1);
    expect(run(line("refs/heads/feat/x"))).toBe(0);
    expect(run(line("refs/tags/v1"))).toBe(0);
  });
});
