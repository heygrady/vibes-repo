import { lstatSync, mkdirSync, readlinkSync, readdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  linkSkills,
  readCatalog,
  skillsAfterPin,
  skillsStatus,
  STANDARD_SKILLS,
} from "../../src/index.ts";
import { repo } from "../fixtures.ts";

const CATALOG = `| Skill | Tier | For |
| --- | --- | --- |
| \`work-loop\` | core | x |
| \`toolchain\` | core | x |
| \`doc-rework\` | optional | x |
`;

const PKG = `node_modules/${STANDARD_SKILLS}`;

/** A customer repo with the skills package installed and `.agents/skills` as given. */
function customer(links: Record<string, string> = {}) {
  const root = repo({
    "package.json": JSON.stringify({ name: "c", devDependencies: { [STANDARD_SKILLS]: "^0.1.0" } }),
    [`${PKG}/package.json`]: JSON.stringify({ name: STANDARD_SKILLS, vibes: { kind: "skills" } }),
    [`${PKG}/README.md`]: CATALOG,
    [`${PKG}/work-loop/SKILL.md`]: "w",
    [`${PKG}/toolchain/SKILL.md`]: "t",
    [`${PKG}/doc-rework/SKILL.md`]: "a",
    ".agents/skills/own-skill/SKILL.md": "mine",
  });
  for (const [name, target] of Object.entries(links))
    symlinkSync(target, join(root, ".agents/skills", name));
  return root;
}

const linksIn = (root: string) =>
  Object.fromEntries(
    readdirSync(join(root, ".agents/skills"))
      .filter((n) => lstatSync(join(root, ".agents/skills", n)).isSymbolicLink())
      .map((n) => [n, readlinkSync(join(root, ".agents/skills", n))]),
  );

const rel = (name: string) => `../../${PKG}/${name}`;

describe("readCatalog", () => {
  it("reads each skill and its tier from the README table", () => {
    expect(readCatalog(`${customer()}/${PKG}`)).toEqual([
      { name: "work-loop", tier: "core" },
      { name: "toolchain", tier: "core" },
      { name: "doc-rework", tier: "optional" },
    ]);
  });
});

describe("linkSkills", () => {
  it("links the core skills relatively into node_modules, leaving the repo's own skills", () => {
    const root = customer();
    const lines = linkSkills(root);
    expect(linksIn(root)).toEqual({ toolchain: rel("toolchain"), "work-loop": rel("work-loop") });
    expect(lines).toHaveLength(2);
    expect(lstatSync(join(root, ".agents/skills/own-skill")).isDirectory()).toBe(true);
    expect(linkSkills(root)).toEqual([]);
  });

  it("leaves a checkout link to a skill the installed package does not have yet", () => {
    const root = customer({ "new-skill": "/home/x/projects/vibes-repo/skills/new-skill" });
    const lines = linkSkills(root);
    expect(linksIn(root)["new-skill"]).toBe("/home/x/projects/vibes-repo/skills/new-skill");
    expect(lines).toContainEqual(
      expect.stringContaining("new-skill left alone: not in the installed"),
    );
  });

  it("leaves another repo's checkout links alone", () => {
    const root = customer({ "label-rig": "/home/x/projects/example-models/skills/label-rig" });
    linkSkills(root);
    expect(linksIn(root)["label-rig"]).toBe("/home/x/projects/example-models/skills/label-rig");
  });

  it("repairs absolute and checkout links, and keeps an optional skill the repo already links", () => {
    const root = customer({
      "work-loop": "/Users/someone/projects/vibes-repo/skills/work-loop",
      "doc-rework": "../../../vibes-repo/skills/doc-rework",
      other: "/elsewhere/vibes-package/skills/other",
    });
    const lines = linkSkills(root) as string[];
    expect(linksIn(root)).toEqual({
      "doc-rework": rel("doc-rework"),
      other: "/elsewhere/vibes-package/skills/other",
      toolchain: rel("toolchain"),
      "work-loop": rel("work-loop"),
    });
    expect(lines.join("\n")).toContain("(was /Users/someone/projects/vibes-repo/skills/work-loop)");
  });

  it("adds and drops optional skills by name, and refuses a name not in the catalog", () => {
    const root = customer();
    linkSkills(root, { add: ["doc-rework"] });
    expect(linksIn(root)["doc-rework"]).toBe(rel("doc-rework"));
    linkSkills(root, { drop: ["doc-rework"] });
    expect(linksIn(root)["doc-rework"]).toBeUndefined();
    expect(linkSkills(root, { add: ["nope"] })).toMatch(/nope is not in .*catalog/);
  });

  it("drops a link to a skill the package no longer has", () => {
    const root = customer({ retired: rel("retired") });
    linkSkills(root);
    expect(linksIn(root).retired).toBeUndefined();
  });

  it("says what to run when the package is not installed", () => {
    const root = repo({ "package.json": JSON.stringify({ name: "c" }) });
    expect(linkSkills(root)).toMatch(/not installed.*repo-doctor pin/);
  });

  it("in the repo that owns the skills, links to its own folder (nothing to change here)", () => {
    const root = repo({
      "package.json": JSON.stringify({ name: "r", workspaces: ["skills"] }),
      "skills/package.json": JSON.stringify({ name: STANDARD_SKILLS, vibes: { kind: "skills" } }),
      "skills/README.md": CATALOG,
      "skills/work-loop/SKILL.md": "w",
      "skills/toolchain/SKILL.md": "t",
      "skills/doc-rework/SKILL.md": "a",
    });
    mkdirSync(join(root, ".agents/skills"), { recursive: true });
    symlinkSync("../../skills/work-loop", join(root, ".agents/skills/work-loop"));
    linkSkills(root);
    expect(linksIn(root)).toEqual({
      toolchain: "../../skills/toolchain",
      "work-loop": "../../skills/work-loop",
    });
  });

  it("plans without writing with dryRun", () => {
    const root = customer();
    expect(linkSkills(root, { dryRun: true })).toHaveLength(2);
    expect(linksIn(root)).toEqual({});
  });
});

describe("after pin, link or pin --latest", () => {
  it("relinks when a skills package was among them, and says nothing otherwise", () => {
    const root = customer();
    expect(skillsAfterPin(root, ["@heygrady/flow"])).toEqual([]);
    expect(skillsAfterPin(root, ["@heygrady/flow", STANDARD_SKILLS])).toHaveLength(2);
    const bare = repo({ "package.json": "{}" });
    expect(skillsAfterPin(bare, [STANDARD_SKILLS])).toEqual([
      `next: yarn, then pkg-doctor skills (${STANDARD_SKILLS} is not installed yet)`,
    ]);
  });
});

describe("skillsStatus (for links)", () => {
  it("says how many links pkg-doctor skills would fix, or nothing when they are in place", () => {
    const root = customer({ "work-loop": "/abs/vibes-repo/skills/work-loop" });
    expect(skillsStatus(root)).toBe(
      "skills: 2 link(s) or relay(s) to write or repair (pkg-doctor skills)",
    );
    linkSkills(root);
    expect(skillsStatus(root)).toBeUndefined();
  });

  it("names the package to pin when links still go into a vibes-repo checkout", () => {
    const root = repo({ "package.json": "{}" });
    mkdirSync(join(root, ".agents/skills"), { recursive: true });
    symlinkSync("/abs/vibes-repo/skills/work-loop", join(root, ".agents/skills/work-loop"));
    expect(skillsStatus(root)).toBe(
      `skills: 1 link(s) into a vibes-repo checkout; repo-doctor pin ${STANDARD_SKILLS}, then pkg-doctor skills`,
    );
    expect(skillsStatus(repo({ "package.json": "{}" }))).toBeUndefined();
  });
});
