import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { main } from "../../../src/cli.ts";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { progressLines } from "../../../src/features/ceremony/progress.ts";
import { readRecord, writeRecord } from "../../../src/features/ceremony/resume.ts";
import { formatStatus, status } from "../../../src/status.ts";
import { sh, tempRepo } from "../../fixtures.ts";
import { branchWork, checkpointed, fast, logFile, merging, now, passing, stub } from "./work.ts";

beforeAll(() => {
  tempRepo.warm();
  branchWork.warm();
  checkpointed.warm();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the ready-to-merge checkpoint", () => {
  it("stops after the CI wait with nothing merged, and a rerun without --merge does nothing", () => {
    const { root, bare } = branchWork();
    const gh = stub(bare);
    const next = { name: "feat/y", what: "the next thing" };
    const first = ceremony(root, { env: gh.env, shell: passing, now, wait: fast, next });
    expect(first).toMatchObject({ branch: "feat/x", pr: 21, merged: false, checkpoint: true });
    expect(first.steps).toEqual(["announce", "clean", "pin", "gate", "version", "pr", "wait"]);
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toEqual([]);
    expect(sh(root, "branch", "--show-current")).toBe("feat/x");
    // --next is kept in the record for the merge run (ceremony.test.ts merges from such a record).
    expect(readRecord(root)).toMatchObject({ done: expect.arrayContaining(["wait"]), next });

    expect(ceremony(root, { env: gh.env, shell: passing, now, wait: fast }).steps).toEqual([]);
  });

  it("--merge goes on from the checkpoint: merges, releases and clears", () => {
    const { root, bare } = checkpointed();
    const gh = merging(bare);
    const second = ceremony(root, { env: gh.env, shell: passing, now, wait: fast, mode: "merge" });
    expect(second).toMatchObject({ merged: true, checkpoint: false });
    expect(second.steps).toEqual(["finish", "release", "next"]);
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toEqual(["pr merge 21 --merge"]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(readFileSync(logFile(root), "utf8")).toContain("RELEASE CEREMONY done: feat/x");
    expect(readRecord(root)).toBeUndefined();
  });

  it("refuses --merge before the checkpoint is reached", () => {
    const { root, bare } = branchWork();
    expect(() =>
      ceremony(root, { env: stub(bare).env, shell: passing, now, wait: fast, mode: "merge" }),
    ).toThrow(/ceremony-state[\s\S]*not at its ready-to-merge checkpoint/);
    expect(readRecord(root)).toBeUndefined();
  });
});

describe("progress", () => {
  it("checks off the done steps and puts the next command on the first open one", () => {
    expect(progressLines(["announce", "clean", "pin"], "checkpoint", "manual")).toEqual([
      "[x] announce",
      "[x] clean",
      "[x] pin",
      "[ ] gate      <- next: yarn vibes-flow ceremony",
      "[ ] version",
      "[ ] pr",
      "[ ] wait",
      "--- ready to merge (the session that holds the owner's approval runs --merge)",
      "[ ] merge",
      "[ ] release",
      "[ ] next",
    ]);
    const atCheckpoint = progressLines([
      "announce",
      "clean",
      "pin",
      "gate",
      "version",
      "pr",
      "wait",
    ]);
    expect(atCheckpoint[8]).toBe("[ ] merge     <- next: yarn vibes-flow ceremony --merge");
    expect(progressLines([], "through")[0]).toBe(
      "[ ] announce  <- next: yarn vibes-flow ceremony --through",
    );
  });

  it("is in status while a ceremony record is open", () => {
    const { root } = tempRepo();
    sh(root, "switch", "-q", "-c", "feat/x");
    writeRecord(root, { branch: "feat/x", done: ["announce", "clean"], pinned: [] });
    const r = status(root, { env: stub("/nowhere").env });
    expect(r.ceremony).toEqual({ branch: "feat/x", done: ["announce", "clean"] });
    expect(formatStatus(r).join("\n")).toContain("[ ] pin       <- next: yarn vibes-flow ceremony");
  });
});

describe("the command line", () => {
  async function run(root: string, ...argv: string[]) {
    const out: string[] = [];
    const err: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void err.push(a.join(" ")));
    const here = process.cwd();
    process.chdir(root);
    try {
      return { code: await main(argv), out: out.join("\n"), err: err.join("\n") };
    } finally {
      process.chdir(here);
    }
  }

  it("prints the progress with a refusal, and refuses --merge with --through", async () => {
    const { root } = branchWork();
    sh(root, "commit", "-q", "--allow-empty", "-m", "chore: unpushed");
    const refused = await run(root, "ceremony", "--merge");
    expect(refused.code).toBe(1);
    expect(refused.err).toContain("[ ] announce  <- next: yarn vibes-flow ceremony");
    expect(refused.err).toContain("refused (ceremony-state)");
    expect((await run(root, "ceremony", "--merge", "--through")).code).toBe(2);
  });

  it("says which session runs --merge, in the help", async () => {
    const help = (await run(tempRepo().root, "ceremony", "--help")).out;
    expect(help).toMatch(/--merge\s+.*session that holds the owner's approval/);
    expect(help).toMatch(/--through\s+/);
  });

  it("finish refuses while a ceremony record is open, pointing at --merge", async () => {
    const { root } = tempRepo();
    sh(root, "switch", "-q", "-c", "feat/x");
    writeRecord(root, { branch: "feat/x", done: ["announce"], pinned: [] });
    const r = await run(root, "finish");
    expect(r.code).toBe(1);
    expect(r.err).toContain("refused (ceremony-state)");
    expect(r.err).toContain("vibes-flow ceremony --merge");
  });
});
