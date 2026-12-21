import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces } from "../../src/index.ts";
import { repo } from "../fixtures.ts";

const CATALOG = `# Skills catalog

| Skill       | Tier     | For          |
| ----------- | -------- | ------------ |
| \`work-loop\` | core     | Every task   |
| \`doc-rework\`  | optional | Headless     |
`;

/** A repo whose `skills/` is the skills package, named in the root workspaces. */
function skillsRepo(files: Record<string, string | null> = {}) {
  return repo({
    "package.json": JSON.stringify({ name: "demo", private: true, workspaces: ["skills"] }),
    "vibes.json": JSON.stringify({
      kind: "standards",
      visibility: "private",
      publish: { strategy: "registry", destinations: ["github-packages"] },
      environments: { local: {}, ci: {} },
    }),
    "skills/package.json": JSON.stringify({
      name: "@demo/skills",
      version: "0.1.0",
      vibes: { kind: "skills" },
      publishConfig: { registry: "https://npm.pkg.github.com" },
    }),
    "skills/README.md": CATALOG,
    "skills/work-loop/SKILL.md": "---\nname: work-loop\n---\n",
    "skills/doc-rework/SKILL.md": "---\nname: doc-rework\n---\n",
    ...files,
  });
}

const rulesAt = (root: string) =>
  checkWorkspaces(root, ["skills"], { locks: false }).map((f) => `${f.rule} ${f.key ?? ""}`.trim());

describe("a skills package (kind skills)", () => {
  it("is content, not code: no src, tests, docs, ESM or build asked of it", () => {
    expect(rulesAt(skillsRepo())).toEqual([]);
  });

  it("warns a skill folder the catalog does not list, a row with no folder, and a folder with no SKILL.md", () => {
    const root = skillsRepo({
      "skills/doc-rework/SKILL.md": null,
      "skills/doc-rework/notes.md": "x",
      "skills/new-one/SKILL.md": "---\nname: new-one\n---\n",
      "skills/README.md": `${CATALOG}| \`gone\` | core | x |\n`,
    });
    expect(rulesAt(root)).toEqual([
      "skills-catalog no-skill-md doc-rework",
      "skills-catalog unlisted new-one",
      "skills-catalog no-folder gone",
    ]);
  });

  it("still asks for a README, the catalog", () => {
    expect(rulesAt(skillsRepo({ "skills/README.md": null }))).toContain("readme");
  });
});
