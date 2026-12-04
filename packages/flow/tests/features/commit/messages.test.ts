import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { main } from "../../../src/cli.ts";
import { messageProblems, withMessages } from "../../../src/features/commit/messages.ts";
import { makePlan } from "../../../src/features/commit/plan.ts";
import { sh, tempRepo, write } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

/** A repo with a workspace and a devnotes change: two groups. */
function twoGroups() {
  const { root, bare } = tempRepo();
  write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.0.0" }\n`);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: workspace");
  write(root, "packages/a/x.ts", "x");
  write(root, ".devnotes/log/2026-11-09.md", "# 2026-11-09\n");
  return { root, bare };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a deletion is not an add", () => {
  it("refuses feat or add on a group that only deletes files", () => {
    const group = {
      id: "packages/a",
      scope: "a",
      type: "refactor",
      stub: "refactor(a): ",
      paths: ["packages/a/x.ts"],
      deletesOnly: true,
    };
    const plan = (message: string) =>
      ({ groups: [{ ...group, message }] }) as unknown as Parameters<typeof messageProblems>[0];
    expect(messageProblems(plan("feat(a): add the x module"))[0]).toMatch(/only deletes files/);
    expect(messageProblems(plan("chore(a): add nothing"))[0]).toMatch(/only deletes files/);
    expect(messageProblems(plan("refactor(a): remove the x module"))).toEqual([]);
  });
});

describe("messages without editing the plan", () => {
  it("proposes a header stub per group from its type and scope", () => {
    const { root } = twoGroups();
    const plan = makePlan(root, { gates: false });
    expect(plan.groups.map((g) => [g.id, g.stub])).toEqual([
      ["packages/a", "feat(a): "],
      ["devnotes", "docs(devnotes): "],
    ]);
  });

  it("fills messages by group id or scope, and refuses an unknown group by name", () => {
    const { root } = twoGroups();
    const plan = withMessages(makePlan(root, { gates: false }), [
      "packages/a=feat(a): add x",
      "devnotes=docs(devnotes): log",
    ]);
    expect(plan.groups.map((g) => g.message)).toEqual(["feat(a): add x", "docs(devnotes): log"]);
    expect(withMessages(plan, ["a=fix(a): by scope"]).groups[0]!.message).toBe("fix(a): by scope");
    expect(() => withMessages(plan, ["nope=feat: x"])).toThrow(
      /no group nope.*packages\/a, devnotes/,
    );
    expect(() => withMessages(plan, ["no equals sign"])).toThrow(/<group>=<message>/);
  });

  it("appends one trailer to every message, once", () => {
    const { root } = twoGroups();
    const trailer = "Committed-by: haiku (low), commit pass";
    const plan = withMessages(
      makePlan(root, { gates: false }),
      ["a=feat(a): add x", `devnotes=docs(devnotes): log\n\n${trailer}`],
      trailer,
    );
    expect(plan.groups.map((g) => g.message)).toEqual([
      `feat(a): add x\n\n${trailer}`,
      `docs(devnotes): log\n\n${trailer}`,
    ]);
  });

  it("names the length of a header over 100 characters", () => {
    const { root } = twoGroups();
    const long = `feat(a): ${"x".repeat(98)}`;
    const plan = withMessages(makePlan(root, { gates: false }), [`packages/a=${long}`]);
    expect(messageProblems(plan)).toEqual([
      `packages/a: "${long}" is 107 characters; a conventional header is at most 100`,
      "devnotes: no message",
    ]);
  });
});

describe("the scope of a message", () => {
  const withMessage = (root: string, message: string) => ({
    ...makePlan(root, { gates: false }),
    groups: [{ ...makePlan(root, { gates: false }).groups[0]!, message }],
  });

  it("is refused when the repo has no such scope, naming it and the nearest", () => {
    const { root } = twoGroups();
    const [p] = messageProblems(withMessage(root, "feat(b): add x"), root);
    expect(p).toContain('unknown scope "b"');
    expect(p).toContain('did you mean "a"');
    expect(messageProblems(withMessage(root, "feat(a): add x"), root)).toEqual([]);
  });

  it("passes every scope the plan itself generates, and is not checked without a root", () => {
    const { root } = twoGroups();
    write(root, "skills/work-loop/SKILL.md", "# x\n");
    write(root, ".changeset/brave-lions-run.md", "---\n---\n");
    write(root, "root.txt", "x");
    const plan = makePlan(root, { gates: false });
    const ids = plan.groups.map((g) => g.scope);
    expect(ids).toEqual(
      expect.arrayContaining(["a", "devnotes", "work-loop", "brave-lions-run", "repo"]),
    );
    for (const g of plan.groups) {
      const planned = { ...plan, groups: [{ ...g, message: `${g.type}(${g.scope}): do it` }] };
      expect({ g: g.id, p: messageProblems(planned, root) }).toEqual({ g: g.id, p: [] });
    }
    expect(messageProblems(withMessage(root, "feat(b): add x"))).toEqual([]);
  });
});

describe("commit --apply --message and --check", () => {
  async function run(root: string, ...argv: string[]) {
    const out: string[] = [];
    const err: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void out.push(a.join(" ")));
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void err.push(a.join(" ")));
    const here = process.cwd();
    process.chdir(root);
    try {
      const code = await main(argv);
      return { code, out: out.join("\n"), err: err.join("\n") };
    } finally {
      process.chdir(here);
    }
  }

  it("checks the messages without committing, then applies them, no JSON edit", async () => {
    const { root } = twoGroups();
    const file = join(root, "..", `plan-${Date.now()}.json`);
    writeFileSync(file, JSON.stringify(makePlan(root, { gates: false })));
    const head = sh(root, "rev-parse", "HEAD");

    const bad = await run(root, "commit", "--apply", file, "--check", "--message", "a=feat(a): x");
    expect(bad.code).toBe(1);
    expect(bad.err).toContain("devnotes: no message");

    const msgs = [
      "--message",
      "a=feat(a): add x",
      "--message",
      "devnotes=docs(devnotes): log",
      "--trailer",
      "Committed-by: test (low), commit pass",
    ];
    const ok = await run(root, "commit", "--apply", file, "--check", ...msgs);
    expect(ok).toMatchObject({ code: 0 });
    expect(ok.out).toContain("ready: 2 groups");
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);

    const applied = await run(root, "commit", "--apply", file, "--no-push", ...msgs);
    expect(applied.code).toBe(0);
    expect(sh(root, "log", "-2", "--format=%s")).toBe("docs(devnotes): log\nfeat(a): add x");
    expect(sh(root, "log", "-1", "--format=%b")).toBe("Committed-by: test (low), commit pass");
  });
});
