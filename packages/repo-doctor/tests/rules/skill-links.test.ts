import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkSkillLinks } from "../../src/rules/index.ts";
import { repo } from "../fixtures.ts";

/** A repo with `.agents/skills`, a skills package installed in node_modules, and the given links. */
function withLinks(links: Record<string, string>): string {
  const root = repo({ "node_modules/@heygrady/vibes-repo-skills/work-loop/SKILL.md": "# x\n" });
  mkdirSync(join(root, ".agents/skills/own-skill"), { recursive: true });
  for (const [name, target] of Object.entries(links))
    symlinkSync(target, join(root, ".agents/skills", name));
  return root;
}

describe("skill-link", () => {
  it("is quiet for a relative link that resolves and for a repo's own skill folder", () => {
    const root = withLinks({
      "work-loop": "../../node_modules/@heygrady/vibes-repo-skills/work-loop",
    });
    expect(checkSkillLinks(root)).toEqual([]);
  });

  it("warns on an absolute link, naming it and the fix, even when it resolves", () => {
    const root = withLinks({ "work-loop": "/Users/someone/projects/vibes-repo/skills/work-loop" });
    const [f, ...rest] = checkSkillLinks(root);
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ rule: "skill-link", severity: "warning", key: "absolute work-loop" });
    expect(f!.message).toMatch(/\.agents\/skills\/work-loop is an absolute link/);
    expect(f!.message).toMatch(/yarn pkg-doctor skills/);
  });

  it("says another repo's skill link cannot be moved yet, instead of the vibes-repo fix", () => {
    const root = withLinks({
      "label-rig": "/Users/someone/projects/example-models/skills/label-rig",
    });
    const [f] = checkSkillLinks(root);
    expect(f!.key).toBe("absolute label-rig");
    expect(f!.message).toMatch(/owning repo has to publish its skills as a package first/);
    expect(f!.message).not.toMatch(/yarn add -D/);
  });

  it("warns on a dangling relative link with the fix, never as an error", () => {
    const root = withLinks({ publish: "../../node_modules/@heygrady/vibes-repo-skills/publish" });
    const found = checkSkillLinks(root);
    expect(found.map((f) => `${f.severity} ${f.key}`)).toEqual(["warning dangling publish"]);
    expect(found[0]!.message).toMatch(/points at nothing\. Fix: `yarn`/);
  });

  it("is quiet when the repo has no .agents/skills", () => {
    expect(checkSkillLinks(repo({}))).toEqual([]);
  });
});
