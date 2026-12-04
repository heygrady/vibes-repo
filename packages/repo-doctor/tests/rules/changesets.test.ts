import { describe, expect, it } from "vite-plus/test";
import { checkChangesets } from "../../src/rules/changesets.ts";
import { repo } from "../fixtures.ts";

const KEPT =
  '---\n"@d/web": minor\n---\n\nCommits to packages/web since web@0.1.0, kept by vibes-publish:\n\n- feat(web): a (abc1234)\n';

describe("checkChangesets (the old changesets layout, ADR 0003)", () => {
  it("is quiet on the new layout: override files in one flat folder, the opt-in in vibes.json", () => {
    expect(checkChangesets(repo({}))).toEqual([]);
    expect(
      checkChangesets(
        repo({
          ".changeset/README.md": "# overrides\n",
          ".changeset/store-one.md": "---\nstore: major\n---\n\n1.0.\n",
        }),
      ),
    ).toEqual([]);
  });

  it("names each piece of the old layout and what to do", () => {
    const found = checkChangesets(
      repo({
        ".changeset/config.json": "{}\n",
        ".changeset/web.md": KEPT,
        ".changeset/python/store.md": "---\nstore: patch\n---\n\nHand note.\n",
        "vibes-hooks.json": JSON.stringify({ commitMsg: { command: "yarn commitlint --edit" } }),
      }),
    );
    expect(found.map((f) => [f.rule, f.severity, f.key])).toEqual([
      ["changesets", "warning", "config"],
      ["changesets", "warning", "python"],
      ["changesets", "warning", "kept"],
      ["changesets", "warning", "commit-msg"],
    ]);
    expect(found[0]?.message).toContain("vibes.json publish.strategy");
    expect(found[1]?.message).toContain(".changeset/python/store.md");
    expect(found[2]?.message).toContain(".changeset/web.md");
    expect(found[3]?.message).toContain('"commitMsg": true');
  });

  it("flags a commit-msg hook turned off", () => {
    const found = checkChangesets(repo({ "vibes-hooks.json": '{ "commitMsg": false }' }));
    expect(found.map((f) => f.key)).toEqual(["commit-msg"]);
  });
});
