import { describe, expect, it } from "vite-plus/test";
import { isKept, parseChangeset, readChangesets, renderChangeset } from "../src/index.ts";
import { tempRepo, write } from "./fixtures.ts";

describe("changeset files", () => {
  it("renders the changesets format and reads it back", () => {
    const text = renderChangeset(new Map([["@demo/web", "minor"]]), "Add a thing.");
    expect(text).toBe('---\n"@demo/web": minor\n---\n\nAdd a thing.\n');
    const back = parseChangeset("x.md", text);
    expect([...back.releases]).toEqual([["@demo/web", "minor"]]);
    expect(back.summary).toBe("Add a thing.");
  });

  it("reads unquoted names and drops none", () => {
    const c = parseChangeset("x.md", "---\nstore: patch\n'other': none\n---\nFix.\n");
    expect([...c.releases]).toEqual([["store", "patch"]]);
  });

  it("reads .changeset/ and .changeset/python/, skipping README and dotfiles", () => {
    const root = tempRepo();
    write(root, ".changeset/brave-dogs.md", '---\n"@demo/web": patch\n---\n\nFix.\n');
    write(root, ".changeset/python/store.md", "---\nstore: minor\n---\n\nAdd.\n");
    write(root, ".changeset/.draft.md", "---\nstore: major\n---\n");
    expect(readChangesets(root).map((c) => c.path)).toEqual([
      ".changeset/brave-dogs.md",
      ".changeset/python/store.md",
    ]);
  });
});

describe("kept changesets from the old hook", () => {
  it("are told apart by their summary, not their path", () => {
    const kept = parseChangeset(
      ".changeset/web.md",
      '---\n"@demo/web": minor\n---\n\nCommits to packages/web since web@0.1.0, kept by vibes-publish:\n\n- feat(web): a (abc1234)\n',
    );
    expect(isKept(kept)).toBe(true);
    expect(
      isKept(parseChangeset(".changeset/web.md", '---\n"@demo/web": major\n---\n\n1.0.\n')),
    ).toBe(false);
  });
});
