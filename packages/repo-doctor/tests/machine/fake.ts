import type { CommandResult, Machine, Tree } from "../../src/machine/system.ts";

export const NOW = Date.parse("2026-12-21T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
export const daysAgo = (n: number): number => NOW - n * DAY;
export const ok = (out = ""): CommandResult => ({ status: 0, out, err: "" });
export const missing: CommandResult = { status: null, out: "", err: "" };

/** A file by its path: its size and when it was written. A `.git` name makes its folder a repo. */
export type Files = Record<string, { bytes?: number; at?: number; text?: string }>;

/** A machine made of a file table and an answer per command; it records what it was asked to do. */
export function fake(files: Files, answer: (line: string) => CommandResult | undefined) {
  const ran: string[] = [];
  const removed: string[] = [];
  const under = (path: string) => Object.keys(files).filter((f) => f.startsWith(`${path}/`));
  const tree = (path: string, cutoff: number): Tree => {
    const all = under(path).map((f) => ({ f, bytes: 0, at: 0, ...files[f] }));
    const sum = (rows: typeof all) => rows.reduce((n, r) => n + r.bytes, 0);
    return {
      bytes: sum(all),
      oldBytes: sum(all.filter((r) => r.at < cutoff)),
      files: all.length,
      newest: Math.max(0, ...all.map((r) => r.at)),
      repos: all
        .filter((r) => /\/\.git(\/HEAD)?$/.test(r.f))
        .map((r) => ({
          path: r.f.replace(/\/\.git(\/HEAD)?$/, ""),
          worktree: r.f.endsWith("/.git"),
        })),
    };
  };
  const machine: Machine = {
    home: "/home/me",
    uid: 501,
    now: NOW,
    run: (command, args) => {
      const line = [command, ...args].join(" ");
      ran.push(line);
      return answer(line) ?? missing;
    },
    exists: (path) => path in files || under(path).length > 0,
    read: (path) => files[path]?.text,
    list: (path) => {
      const names = new Map<string, boolean>();
      for (const f of under(path)) {
        const [name, ...rest] = f.slice(path.length + 1).split("/");
        names.set(name!, rest.length > 0);
      }
      return [...names].map(([name, dir]) => ({ name, dir }));
    },
    tree,
    remove: (path) => {
      removed.push(path);
      for (const f of [path, ...under(path)]) delete files[f];
    },
  };
  return { machine, ran, removed };
}
