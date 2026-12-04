import { beforeAll, describe, expect, it } from "vite-plus/test";
import { carriedDoneLine, dirtyGroups, formatDirty } from "../../../src/features/finish/dirty.ts";
import { formatStatus, status } from "../../../src/status.ts";
import { commit, sh, stubGh, tempRepo, write } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

const DONE = "- RELEASE CEREMONY done: feat/x -> main (PR #3, merge abc1234), 12:00.\n";

describe("dirty paths and their owners", () => {
  it("groups dirty paths by workspace and names the open ticket that mentions each", () => {
    const { root } = tempRepo();
    write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.0.0" }\n`);
    commit(
      root,
      ".devnotes/tickets/open/261109-x-thing.md",
      "---\ntitle: x\n---\n\nTouches `packages/a/src/x.ts`.\n",
      "docs: ticket",
    );
    write(root, "packages/a/src/x.ts", "x");
    write(root, "stray.txt", "?");
    const groups = dirtyGroups(root);
    expect(groups).toEqual([
      {
        id: "packages/a",
        paths: ["packages/a/package.json", "packages/a/src/x.ts"],
        owners: ["261109-x-thing"],
      },
      { id: "repo", paths: ["stray.txt"], owners: [] },
    ]);
    expect(formatDirty(groups)).toEqual([
      "packages/a: packages/a/package.json, packages/a/src/x.ts (named in 261109-x-thing)",
      "repo: stray.txt (unclaimed)",
    ]);
  });
});

describe("folder claims", () => {
  it("lets a ticket naming a folder claim the files under it; the most specific claim wins", () => {
    const { root } = tempRepo();
    for (const [name, text] of [
      ["261109-a-folder", "Work in `packages/a` and `packages`."],
      ["261109-a-file", "Fix packages/a/src/x.ts first."],
      ["261109-ab", "Only packages/ab."],
    ])
      commit(
        root,
        `.devnotes/tickets/open/${name}.md`,
        `---\ntitle: t\n---\n\n${text}\n`,
        "docs: t",
      );
    write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.0.0" }\n`);
    write(root, "packages/ab/package.json", `{ "name": "@d/ab", "version": "0.0.0" }\n`);
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore: workspaces");
    write(root, "packages/a/src/x.ts", "x");
    write(root, "packages/a/src/y.ts", "y");
    write(root, "packages/ab/z.ts", "z");
    write(root, "packages/c.txt", "c");
    expect(dirtyGroups(root).map((g) => [g.id, g.owners])).toEqual([
      ["packages/a", ["261109-a-file", "261109-a-folder"]],
      ["packages/ab", ["261109-ab"]],
      ["repo", []],
    ]);
  });
});

describe("the done line carried on main (logs from vibes-flow before 2026-12-03)", () => {
  it("is expected, not dirt: status says so and counts nothing dirty", () => {
    const { root } = tempRepo();
    commit(root, ".devnotes/log/2026-11-09.md", "# 2026-11-09\n\n", "docs: log");
    write(root, ".devnotes/log/2026-11-09.md", `# 2026-11-09\n\n${DONE}`);
    expect(carriedDoneLine(root)).toBe(".devnotes/log/2026-11-09.md");
    expect(dirtyGroups(root)).toEqual([]);
    const r = status(root, { env: stubGh(undefined).env });
    expect(r).toMatchObject({ dirty: 0, carried: ".devnotes/log/2026-11-09.md" });
    expect(formatStatus(r).join("\n")).toContain("carried: .devnotes/log/2026-11-09.md");
  });

  it("also in a new day file, but not beside other changes or off main", () => {
    const { root } = tempRepo();
    write(root, ".devnotes/log/2026-11-10.md", `# 2026-11-10\n\n${DONE}`);
    expect(carriedDoneLine(root)).toBe(".devnotes/log/2026-11-10.md");
    write(root, "other.txt", "o");
    expect(carriedDoneLine(root)).toBeUndefined();
    sh(root, "switch", "-q", "-c", "feat/y");
    sh(root, "clean", "-fdq", "--", "other.txt");
    expect(carriedDoneLine(root)).toBeUndefined();
  });

  it("in a per-person day file too", () => {
    const { root } = tempRepo();
    write(root, ".devnotes/log/2026-11-10-alice.md", `# 2026-11-10 (alice)\n\n${DONE}`);
    expect(carriedDoneLine(root)).toBe(".devnotes/log/2026-11-10-alice.md");
  });

  it("is not carried when the log change is anything more than that one line", () => {
    const { root } = tempRepo();
    commit(root, ".devnotes/log/2026-11-09.md", "# 2026-11-09\n\n", "docs: log");
    write(root, ".devnotes/log/2026-11-09.md", `# 2026-11-09\n\n${DONE}- a note\n`);
    expect(carriedDoneLine(root)).toBeUndefined();
    expect(dirtyGroups(root).map((g) => g.id)).toEqual(["devnotes"]);
  });
});
