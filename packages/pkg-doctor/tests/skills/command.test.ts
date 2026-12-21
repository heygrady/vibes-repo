import { lstatSync, readdirSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { STANDARD_SKILLS } from "@heygrady/repo-doctor";
import { describe, expect, it } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { repo } from "../fixtures.ts";

const CATALOG = `| Skill | Tier | For |
| --- | --- | --- |
| \`work-loop\` | core | x |
| \`toolchain\` | core | x |
| \`doc-rework\` | optional | x |
`;

const PKG = `node_modules/${STANDARD_SKILLS}`;

/** A customer repo with the skills package installed (repo-doctor's tests cover the linking). */
function customer() {
  return repo({
    "package.json": JSON.stringify({ name: "c", devDependencies: { [STANDARD_SKILLS]: "^0.1.0" } }),
    [`${PKG}/package.json`]: JSON.stringify({ name: STANDARD_SKILLS, vibes: { kind: "skills" } }),
    [`${PKG}/README.md`]: CATALOG,
    [`${PKG}/work-loop/SKILL.md`]: "w",
    [`${PKG}/toolchain/SKILL.md`]: "t",
    [`${PKG}/doc-rework/SKILL.md`]: "a",
    ".agents/skills/own-skill/SKILL.md": "mine",
  });
}

const linksIn = (root: string) =>
  Object.fromEntries(
    readdirSync(join(root, ".agents/skills"))
      .filter((n) => lstatSync(join(root, ".agents/skills", n)).isSymbolicLink())
      .map((n) => [n, readlinkSync(join(root, ".agents/skills", n))]),
  );

describe("pkg-doctor skills (the command)", () => {
  async function inRepo(root: string, ...argv: string[]) {
    const out: string[] = [];
    const err: string[] = [];
    const log = console.log;
    const error = console.error;
    console.log = (...a: unknown[]) => void out.push(a.join(" "));
    console.error = (...a: unknown[]) => void err.push(a.join(" "));
    const here = process.cwd();
    process.chdir(root);
    try {
      return { code: await main(argv), out: out.join("\n"), err: err.join("\n") };
    } finally {
      process.chdir(here);
      console.log = log;
      console.error = error;
    }
  }

  it("links with --add, plans with --dry-run, and exits 1 when the package is missing", async () => {
    const root = customer();
    const planned = await inRepo(root, "skills", "--dry-run", "--add", "doc-rework");
    expect(planned).toMatchObject({ code: 0 });
    expect(planned.out.split("\n")).toHaveLength(3);
    expect(linksIn(root)).toEqual({});
    expect((await inRepo(root, "skills")).code).toBe(0);
    expect(Object.keys(linksIn(root))).toEqual(["toolchain", "work-loop"]);
    expect((await inRepo(root, "skills")).out).toBe("skills: every link is in place");
    const bare = repo({ "package.json": "{}" });
    expect(await inRepo(bare, "skills")).toMatchObject({ code: 1 });
  });
});
