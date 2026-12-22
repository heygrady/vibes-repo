import { describe, expect, it } from "vite-plus/test";
import { database, holders, oldThreads, pruneCodex } from "../../src/machine/codex.ts";
import type { CommandResult } from "../../src/machine/system.ts";
import { fake, ok } from "./fake.ts";

const id = (n: number): string => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const DB = "/home/me/.codex/state_5.sqlite";

interface Codex {
  /** Old, unpinned, unnamed threads, oldest first. */
  old: string[];
  /** Rows of parent|child|kept. */
  edges?: string[];
  open?: string;
  delete?: (id: string) => CommandResult;
}

/** Codex's database and command, answering from a list of old threads. */
function codex({ old, edges = [], open = "p1\nn/dev/null\n", ...with_ }: Codex) {
  const left = new Set(old);
  return fake({ [DB]: {}, "/home/me/.codex/state_4.sqlite": {} }, (line) => {
    if (line.startsWith("lsof")) return ok(open);
    if (line.includes("count(*)")) return ok(`${old.length + 2}\n`);
    if (line.includes("thread_spawn_edges")) return ok(edges.join("\n"));
    if (line.includes("select 1")) return ok(left.has(/'(.+?)'/.exec(line)![1]!) ? "1\n" : "");
    const limit = / limit (\d+)$/.exec(line);
    if (limit) return ok([...left].slice(0, Number(limit[1])).join("\n"));
    if (line === "codex --version") return ok("codex-cli 0.179.0");
    const asked = /^codex delete --force (.+)$/.exec(line)?.[1];
    if (!asked) return undefined;
    const got = with_.delete?.(asked) ?? ok();
    if (got.status === 0) left.delete(asked);
    return got;
  });
}
const deletes = (ran: string[]) => ran.flatMap((l) => l.split("codex delete --force ")[1] ?? []);

describe("which Codex threads are old", () => {
  it("reads the newest numbered database, read-only", () => {
    const { machine, ran } = codex({ old: [id(1)] });
    expect(database(machine, "state")).toBe(DB);
    expect(oldThreads(machine, 5)).toEqual({ old: 3, ids: [id(1)] });
    const reads = ran.filter((l) => l.startsWith("sqlite3"));
    expect(reads.every((l) => /\?(mode=ro|immutable=1) select/.test(l))).toBe(true);
  });

  it("holds every ancestor of a thread that must stay", () => {
    const held = holders([
      ["a", "b", false],
      ["b", "c", true],
      ["x", "y", false],
    ]);
    expect([...held].sort()).toEqual(["a", "b"]);
  });

  it("leaves out a thread with a recent child and one a process has open", () => {
    const { machine } = codex({
      old: [id(1), id(2), id(3)],
      edges: [`${id(1)}|${id(9)}|1`],
      open: `n/home/me/.codex/sessions/2026/12/01/rollout-2026-12-01T09-00-00-${id(2)}.jsonl\n`,
    });
    expect(oldThreads(machine, 5)?.ids).toEqual([id(3)]);
  });
});

describe("pruneCodex", () => {
  it("deletes at most the cap, oldest first, and nothing in a dry run", () => {
    const { machine, ran } = codex({ old: [id(1), id(2), id(3)] });
    expect(pruneCodex(machine, false, 2).lines[0]).toContain("would delete 2 of 5");
    expect(deletes(ran)).toEqual([]);
    expect(pruneCodex(machine, true, 2).lines).toEqual([
      "codex: deleted 2 of 5 threads older than 7 days",
    ]);
    expect(deletes(ran)).toEqual([id(1), id(2)]);
  });

  it("goes on past a refused thread to fill its batch", () => {
    const refuse = (asked: string) =>
      asked === id(1) ? { status: 1, out: "", err: "x\nthread has forks\n" } : ok();
    const { machine } = codex({ old: [id(1), id(2)], delete: refuse });
    expect(pruneCodex(machine, true, 1)).toEqual({
      lines: [
        "codex: deleted 1 of 4 threads older than 7 days",
        "codex: 1 not deleted; the last said: thread has forks",
      ],
      failed: false,
    });
  });

  it("stops and fails after ten refusals in a row", () => {
    const old = Array.from({ length: 30 }, (_, n) => id(n));
    const { machine, ran } = codex({ old, delete: () => ({ status: 1, out: "", err: "locked" }) });
    expect(pruneCodex(machine, true, 20).failed).toBe(true);
    expect(deletes(ran)).toHaveLength(10);
  });

  it("asks again before each delete: a thread that went with its parent is not deleted twice", () => {
    const old = [id(1), id(2)];
    const c = codex({ old });
    const run = c.machine.run;
    const machine = {
      ...c.machine,
      run: (command: string, args: readonly string[]) =>
        args.join(" ").includes(`select 1 from threads t where t.id = '${id(2)}'`)
          ? ok("")
          : run(command, args),
    };
    pruneCodex(machine, true, 5);
    expect(deletes(c.ran)).toEqual([id(1)]);
  });

  it("deletes nothing when open files cannot be listed, and skips a machine without Codex", () => {
    const { machine, ran } = codex({ old: [id(1)], open: "" });
    expect(pruneCodex(machine, true).failed).toBe(true);
    expect(deletes(ran)).toEqual([]);
    expect(pruneCodex(fake({}, () => undefined).machine, true).failed).toBe(false);
  });
});
