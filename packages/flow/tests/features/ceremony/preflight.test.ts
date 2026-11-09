import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { readRecord } from "../../../src/features/ceremony/resume.ts";
import type { Shell } from "../../../src/features/ceremony/shell.ts";
import { commit, sh, tempRepo, write } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

const now = new Date(2026, 10, 8, 16, 0);
const passing: Shell = () => ({ status: 0, output: "" });

/** feat/x with a BRANCH OPEN line and one feature commit, pushed. */
function branchWork(extraLog = "") {
  const { root } = tempRepo();
  sh(root, "switch", "-q", "-c", "feat/x");
  write(
    root,
    ".devnotes/log/2026-11-08.md",
    `# 2026-11-08\n\n- BRANCH OPEN: feat/x, make the thing, 09:00; agents commit here.\n${extraLog}`,
  );
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "docs(devnotes): open feat/x");
  commit(root, "a.txt", "a", "feat(a): add the thing");
  sh(root, "push", "-q", "-u", "origin", "feat/x");
  return root;
}

/** Nothing written: same HEAD, no RELEASE CEREMONY line, no resume record. */
function untouched(root: string, head: string) {
  expect(sh(root, "rev-parse", "HEAD")).toBe(head);
  expect(readFileSync(join(root, ".devnotes/log/2026-11-08.md"), "utf8")).not.toContain(
    "RELEASE CEREMONY",
  );
  expect(readRecord(root)).toBeUndefined();
}

describe("preconditions before the announce", () => {
  it("refuses a dirty tree, naming the paths, before writing anything", () => {
    const root = branchWork();
    const head = sh(root, "rev-parse", "HEAD");
    write(root, "stray.txt", "?");
    expect(() => ceremony(root, { now, shell: passing })).toThrow(
      /refused \(dirty-tree\)[\s\S]*repo: stray\.txt \(unclaimed\)/,
    );
    untouched(root, head);
  });

  it("refuses an open hold before writing anything", () => {
    const root = branchWork("- HOLD: flaky fixture, 10:00\n");
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => ceremony(root, { now, shell: passing })).toThrow(/refused \(hold\)/);
    untouched(root, head);
  });
});
