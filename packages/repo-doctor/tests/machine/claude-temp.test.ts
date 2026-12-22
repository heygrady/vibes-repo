import { mkdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { pruneClaudeTemp, sessionFolders, tempFolders } from "../../src/machine/claude-temp.ts";
import { type CommandResult, thisMachine } from "../../src/machine/system.ts";
import { tempDir } from "../temp.ts";
import { daysAgo, fake, type Files, ok } from "./fake.ts";

const TEMP = "/private/tmp/claude-501";
const OLD = `${TEMP}/s/111/scratchpad`;
const REPO = `${OLD}/checkout`;
const old = { bytes: 100, at: daysAgo(9) };

function temp(files: Files, answer: (line: string) => CommandResult | undefined = () => undefined) {
  return fake(
    files,
    (line) => answer(line) ?? (line.startsWith("lsof") ? ok("n/dev/null\n") : undefined),
  );
}
const why = (m: ReturnType<typeof temp>["machine"]) => tempFolders(m).map((f) => f.keep);

describe("which session folders stay", () => {
  it("knows a session folder from anything else at the top", () => {
    const { machine } = temp({
      [`${OLD}/a`]: old,
      [`${TEMP}/-Users-me-work/abc/tasks/x`]: old,
      [`${TEMP}/bash-edit-diff/x/y`]: old,
      [`${TEMP}/notes.txt`]: old,
    });
    expect(sessionFolders(machine)).toEqual({
      sessions: [`${TEMP}/s/111`, `${TEMP}/-Users-me-work/abc`],
      other: [`${TEMP}/bash-edit-diff`, `${TEMP}/notes.txt`],
    });
  });

  it("goes by the newest write anywhere inside", () => {
    const files = { [`${OLD}/a`]: old, [`${OLD}/deep/b`]: { bytes: 1, at: daysAgo(6) } };
    expect(why(temp(files).machine)).toEqual(["written in the last 7 days"]);
    expect(why(temp({ [`${OLD}/a`]: old }).machine)).toEqual([undefined]);
  });

  it("keeps an open or listed session, and everything when open files cannot be listed", () => {
    const files = { [`${TEMP}/-w/abc/tasks/x`]: old };
    const open = temp(files, () => ok(`n${TEMP}/-w/abc/tasks/x\n`));
    expect(why(open.machine)).toEqual(["in use"]);
    const session = { "/home/me/.claude/sessions/12.json": { text: '{"sessionId":"abc"}' } };
    expect(why(temp({ ...files, ...session }).machine)).toEqual(["a live session"]);
    expect(why(temp(files, () => ok("")).machine)).toEqual(["cannot list open files"]);
  });
});

describe("a checkout in an idle folder", () => {
  const worktree = (): Files => ({ [`${REPO}/.git`]: old, [`${REPO}/a.ts`]: old });
  /** git, by the words after `-C <repo>`; anything not named succeeds and says nothing. */
  const git =
    (says: Record<string, CommandResult>) =>
    (line: string): CommandResult | undefined => {
      if (!line.startsWith("git -C ")) return undefined;
      const key = Object.keys(says).find((k) => line.includes(` ${k}`));
      return key ? says[key] : ok();
    };

  it.each([
    ["changed files", { status: ok(" M a.ts\n") }, "uncommitted work"],
    ["ignored files that no tool rebuilds", { status: ok("!! .local/\n") }, "may exist nowhere"],
    ["a commit on no branch", { log: ok("abc123\n") }, "commits only in"],
    ["no repo to answer", { status: { status: 128, out: "", err: "x" } }, "git cannot read"],
  ])("stays with %s", (_name, says, reason) => {
    const { machine, removed } = temp(worktree(), git(says));
    expect(pruneClaudeTemp(machine, true).lines[0]).toContain(reason);
    expect(removed).toEqual([]);
  });

  it("goes through git worktree remove first, and stays when git refuses", () => {
    const clean = { status: ok("!! node_modules/\n!! packages/a/.venv/\n") };
    const good = temp(worktree(), git(clean));
    expect(pruneClaudeTemp(good.machine, true).lines[0]).toContain("deleted");
    expect(good.ran).toContain(`git -C ${REPO} worktree remove ${REPO}`);
    expect(good.removed).toEqual([`${TEMP}/s/111`]);
    const locked = { status: 128, out: "", err: "locked" };
    const refused = temp(worktree(), git({ ...clean, "worktree remove": locked }));
    expect(pruneClaudeTemp(refused.machine, true).failed).toBe(true);
    expect(refused.removed).toEqual([]);
  });

  it("stays when a clone has a stash", () => {
    const clone = { [`${REPO}/.git/HEAD`]: old };
    const { machine } = temp(clone, git({ "stash list": ok("stash@{0}\n") }));
    expect(tempFolders(machine)[0]?.keep).toContain("commits only in");
  });
});

describe("the dry run", () => {
  it("lists and deletes nothing", () => {
    const { machine, removed } = temp({ [`${OLD}/a`]: old });
    const { lines } = pruneClaudeTemp(machine, false);
    expect(lines[0]).toMatch(/0 MiB {2}2026-12-12 {2}.*\/s\/111 {2}would delete/);
    expect(removed).toEqual([]);
  });
});

describe("the walk of a real folder", () => {
  it("counts files without following a link, and finds a worktree", () => {
    const root = tempDir("repo-doctor-machine-");
    const outside = tempDir("repo-doctor-machine-out-");
    writeFileSync(join(outside, "big"), "x".repeat(100_000));
    mkdirSync(join(root, "wt"));
    writeFileSync(join(root, "wt/.git"), "gitdir: /elsewhere");
    symlinkSync(outside, join(root, "link"));
    const past = new Date(daysAgo(30));
    utimesSync(join(root, "wt/.git"), past, past);
    const tree = thisMachine().tree(root, daysAgo(7));
    expect(tree.files).toBe(2); // the .git file and the link itself
    expect(tree.bytes).toBeLessThan(100_000);
    expect(tree.repos).toEqual([{ path: join(root, "wt"), worktree: true }]);
    expect(tree.newest).toBeGreaterThan(past.getTime());
  });
});
