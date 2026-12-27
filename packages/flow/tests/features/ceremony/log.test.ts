import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  appendLine,
  logsPerPerson,
  branchOpenLine,
  ceremonyDoneLine,
  ceremonyLine,
  holdClearedLine,
  holdLine,
  parseLog,
  readEvents,
} from "../../../src/features/ceremony/log.ts";
import { ceremonyOpen, openState } from "../../../src/features/ceremony/state.ts";
import { write } from "../../fixtures.ts";
import { tempDir } from "../../temp.ts";

// Line shapes copied from the real logs of vibes-repo, a hybrid TS+Python ML repo, and a model-hosting repo.
const REAL = `# 2026-11-08

- BRANCH OPEN: feat/models-and-feeds, the next hot PR branch (models and feeds work in flight), 12:27; agents commit here, release ceremony announced before merge. Links back.
- RELEASE CEREMONY: feat/release-ci, 12:14, about 40 min. Agents: reach a green commit.
- RELEASE CEREMONY done, 12:27: feat/release-ci merged as PR #2 (6e823b4), CI green.
- RELEASE CEREMONY done: chore/release-pkg-doctor -> main via PR #4 (pkg-doctor@0.3.0). No feature branch open.
- BRANCH OPEN (retroactive): feat/github-release-workflow, merged as PR #1.
- 12:02 RELEASE CEREMONY waiting on the owner: rig-core@0.2.0 versioned.
- (pointer, for vibes-repo's log; no vibes-repo branch is open) RELEASE CEREMONY done: chore/release-git-hooks -> main via PR #7
- BRANCH OPEN lines (retroactive): vibes-repo feat/x, all merged
`;

describe("parseLog", () => {
  it("reads the real line shapes and skips prose about them", () => {
    const events = parseLog(REAL, "2026-11-08");
    expect(events.map((e) => [e.kind, e.text, e.time])).toEqual([
      ["branch-open", "feat/models-and-feeds", "12:27"],
      ["ceremony", "feat/release-ci", "12:14"],
      ["ceremony-done", "feat/release-ci", undefined],
      ["ceremony-done", "chore/release-pkg-doctor", undefined],
    ]);
    expect(events[0]).toMatchObject({ date: "2026-11-08", line: 3 });
  });

  it("reads the hold pair, snag text with commas, and the time on a hold", () => {
    const events = parseLog(
      `- HOLD: red check on linux, rig-core pin missing, 14:05\n- HOLD cleared: red check on linux, rig-core pin missing\n`,
      "2026-11-08",
    );
    expect(events.map((e) => [e.kind, e.text, e.time])).toEqual([
      ["hold", "red check on linux, rig-core pin missing", "14:05"],
      ["hold-cleared", "red check on linux, rig-core pin missing", undefined],
    ]);
  });

  it("round-trips the lines it writes", () => {
    const text = [
      branchOpenLine("feat/a", "do a thing", "09:00"),
      ceremonyLine("feat/a", "10:00", 5),
      holdLine("snag", "10:01"),
      holdClearedLine("snag"),
      ceremonyDoneLine("feat/a", "a@1.0.0"),
    ].join("\n");
    expect(parseLog(text, "d").map((e) => [e.kind, e.text])).toEqual([
      ["branch-open", "feat/a"],
      ["ceremony", "feat/a"],
      ["hold", "snag"],
      ["hold-cleared", "snag"],
      ["ceremony-done", "feat/a"],
    ]);
  });
});

describe("openState", () => {
  it("answers which branch or ceremony is open, and which holds", () => {
    const state = openState(
      parseLog(
        [
          branchOpenLine("feat/a", "a", "09:00"),
          branchOpenLine("feat/b", "b", "09:10"),
          ceremonyLine("feat/a", "10:00", 5),
          holdLine("snag one", "10:01"),
          holdLine("snag two", "10:02"),
          holdClearedLine("Snag One"),
        ].join("\n"),
        "d",
      ),
    );
    expect(state.branches.map((e) => e.text)).toEqual(["feat/a", "feat/b"]);
    expect(state.ceremonies.map((e) => e.text)).toEqual(["feat/a"]);
    expect(state.holds.map((e) => e.text)).toEqual(["snag two"]);
    expect(ceremonyOpen(state)).toBe(true);
    expect(ceremonyOpen(state, "feat/b")).toBe(false);
  });

  it("closes a branch and its ceremony with the done line, and a later open reopens it", () => {
    const lines = [
      branchOpenLine("feat/a", "a", "09:00"),
      ceremonyLine("feat/a", "10:00", 5),
      ceremonyDoneLine("feat/a"),
    ];
    expect(openState(parseLog(lines.join("\n"), "d"))).toMatchObject({
      branches: [],
      ceremonies: [],
    });
    const again = openState(
      parseLog([...lines, branchOpenLine("feat/a", "a2", "11:00")].join("\n"), "d"),
    );
    expect(again.branches).toHaveLength(1);
    expect(again.ceremonies).toHaveLength(0);
  });
});

describe("the files", () => {
  it("appends to today's log, creating it with a heading, and reads open state across days", () => {
    const root = tempDir("vibes-flow-log-");
    expect(readEvents(root)).toEqual([]);
    write(
      root,
      ".devnotes/log/2026-11-07.md",
      `# 2026-11-07\n\n${branchOpenLine("feat/a", "a", "09:00")}`,
    );
    const file = appendLine(root, holdLine("snag", "10:00"), new Date(2026, 10, 8, 10, 0));
    expect(file.endsWith(".devnotes/log/2026-11-08.md")).toBe(true);
    expect(readFileSync(file, "utf8")).toBe("# 2026-11-08\n\n- HOLD: snag, 10:00\n");
    appendLine(root, holdClearedLine("snag"), new Date(2026, 10, 8, 11, 0));
    const state = openState(readEvents(root));
    expect(state.branches.map((e) => e.text)).toEqual(["feat/a"]);
    expect(state.holds).toEqual([]);
  });

  it("writes and reads per-person day files in a repo that logs per person", () => {
    const root = tempDir("vibes-flow-log-");
    write(
      root,
      ".devnotes/log/2026-11-07-bob.md",
      `# 2026-11-07 (bob)\n\n${branchOpenLine("feat/a", "a", "09:00")}`,
    );
    expect(logsPerPerson(root)).toBe(true);
    const file = appendLine(root, holdLine("snag", "10:00"), new Date(2026, 10, 8, 10, 0), "alice");
    expect(file.endsWith(".devnotes/log/2026-11-08-alice.md")).toBe(true);
    expect(readFileSync(file, "utf8")).toBe("# 2026-11-08 (alice)\n\n- HOLD: snag, 10:00\n");
    const events = readEvents(root);
    expect(events.map((e) => `${e.date} ${e.kind}`)).toEqual([
      "2026-11-07 branch-open",
      "2026-11-08 hold",
    ]);
    expect(openState(events).branches.map((e) => e.text)).toEqual(["feat/a"]);
  });

  it("counts days, not files, for the days window", () => {
    const root = tempDir("vibes-flow-log-");
    write(root, ".devnotes/log/2026-11-06-bob.md", `${holdLine("old", "09:00")}\n`);
    write(root, ".devnotes/log/2026-11-07-alice.md", `${holdLine("a", "09:00")}\n`);
    write(root, ".devnotes/log/2026-11-07-bob.md", `${holdLine("b", "09:00")}\n`);
    expect(readEvents(root, { days: 1 }).map((e) => e.text)).toEqual(["a", "b"]);
  });

  it("logs to the shared day file when nobody logs per person", () => {
    const root = tempDir("vibes-flow-log-");
    write(root, ".devnotes/log/2026-11-07.md", "# 2026-11-07\n");
    expect(logsPerPerson(root)).toBe(false);
  });

  it("starts a new line after a file that does not end with one", () => {
    const root = tempDir("vibes-flow-log-");
    write(root, ".devnotes/log/2026-11-08.md", "# 2026-11-08\n\n- note");
    appendLine(root, "- HOLD: x, 10:00", new Date(2026, 10, 8));
    expect(readFileSync(join(root, ".devnotes/log/2026-11-08.md"), "utf8")).toBe(
      "# 2026-11-08\n\n- note\n- HOLD: x, 10:00\n",
    );
  });
});
