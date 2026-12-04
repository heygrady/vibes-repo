import { describe, expect, it } from "vite-plus/test";
import { lenientCommits, messageProblems, parseCommit } from "../src/index.ts";

describe("parseCommit", () => {
  it("reads type, scope and header", () => {
    expect(parseCommit("a", "Feat(block-store): add pages\n\nbody")).toEqual({
      sha: "a",
      type: "feat",
      scope: "block-store",
      breaking: false,
      header: "Feat(block-store): add pages",
    });
  });

  it("marks breaking from ! or a BREAKING CHANGE footer", () => {
    expect(parseCommit("a", "feat!: drop v1")?.breaking).toBe(true);
    expect(parseCommit("a", "fix(x)!: rename")?.breaking).toBe(true);
    expect(parseCommit("a", "fix: x\n\nBREAKING CHANGE: ids moved")?.breaking).toBe(true);
    expect(parseCommit("a", "fix: x\n\nBREAKING-CHANGE: ids moved")?.breaking).toBe(true);
  });

  it("returns undefined for a header that is not conventional", () => {
    expect(parseCommit("a", "Merge branch 'x'")).toBeUndefined();
    expect(parseCommit("a", "feat:")).toBeUndefined();
  });
});

describe("messageProblems (the strict check: commit-msg hook and vibes-flow commit)", () => {
  it("passes Conventional Commits 1.0 headers of the standard's types", () => {
    for (const m of [
      "feat(flow): add the thing\n\nbody\n",
      "fix: a bug\n# Please enter the commit message\n",
      "feat(x)!: drop v1",
      "refactor(publish/src): move it\n\nBREAKING CHANGE: moved\n\nCommitted-by: x",
    ])
      expect({ m, p: messageProblems(m) }).toEqual({ m, p: [] });
  });

  it("passes the messages git writes itself, unless told not to", () => {
    for (const m of [
      "Merge branch 'main' into feat/x",
      "Merge pull request #12 from heygrady/feat/x",
      'Revert "feat(x): add y"\n\nThis reverts commit abc.',
      "fixup! feat: x",
      "squash! fix: y",
      "amend! fix: y",
    ]) {
      expect({ m, p: messageProblems(m) }).toEqual({ m, p: [] });
      expect(messageProblems(m, { gitMade: false })).not.toEqual([]);
    }
  });

  it("refuses what history used to count loosely, naming the fix", () => {
    expect(messageProblems("wip")).toEqual([
      '"wip" is not a conventional header (<type>(<scope>): <what>)',
    ]);
    expect(messageProblems("feat:no-space")).toEqual([
      '"feat:no-space" is not a conventional header (<type>(<scope>): <what>): one space after the colon',
    ]);
    expect(messageProblems("Feat(x): y")[0]).toContain("the type is lowercase");
    expect(messageProblems("feat(a b): y")[0]).toContain("not a conventional header");
    expect(messageProblems("feat:  two spaces")[0]).toContain("not a conventional header");
    expect(messageProblems("feat(x):")[0]).toContain("not a conventional header");
  });

  it("refuses an unknown type, a long header, a body without a blank line, an empty message", () => {
    expect(messageProblems("feature(x): add")[0]).toContain('unknown type "feature"');
    const long = `feat(a): ${"x".repeat(98)}`;
    expect(messageProblems(long)).toEqual([
      `"${long}" is 107 characters; a conventional header is at most 100`,
    ]);
    expect(messageProblems("feat: a\nbody")).toEqual([
      'a blank line goes between the header and the body ("feat: a")',
    ]);
    expect(messageProblems("\n# only comments\n")).toEqual(["the message is empty"]);
  });

  it("parses every header it passes, with the same type", () => {
    for (const m of ["feat(x)!: y", "fix: z", "docs(skills): w"])
      expect(parseCommit("a", m)?.type).toBe(m.split(/[(!:]/)[0]);
  });
});

describe("lenientCommits", () => {
  it("names the counted commits whose header the strict check refuses now", () => {
    const commits = ["feat:x", "Fix(web): y", "fix(web): z"].map((m) => parseCommit("a", m)!);
    expect(lenientCommits(commits).map((c) => c.header)).toEqual(["feat:x", "Fix(web): y"]);
  });
});

describe("messageProblems: the subject starts lowercase (commitlint's subject-case)", () => {
  it("refuses a sentence-, start- or pascal-case subject, naming the fix", () => {
    for (const m of ["feat(flow): Capital start", "fix: Add Thing", "docs: Dependabot secret set"])
      expect({ m, n: messageProblems(m).length }).toEqual({ m, n: 1 });
    expect(messageProblems("feat(flow): Capital start")[0]).toContain("lowercase");
  });

  it("passes a lowercase start and an identifier that is capitalised on purpose", () => {
    for (const m of [
      "feat(flow): lowercase start",
      "docs(repo): AGENTS.md says where to start",
      "docs: README and CHANGELOG",
      "docs: CI gates run first",
      "docs(devnotes): RELEASE CEREMONY done feat/x",
      "docs: SKILL.md lists scopes",
      "docs: PR body names the ADR",
      "feat: MarketStore reads the cache",
      "fix: 3d plots render",
    ])
      expect({ m, p: messageProblems(m) }).toEqual({ m, p: [] });
  });

  it("does not apply to the messages git writes itself", () => {
    expect(messageProblems('Revert "feat: Capital"')).toEqual([]);
  });
});
