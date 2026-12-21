import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { linkSkills, skillsStatus, STANDARD_SKILLS } from "../../src/index.ts";
import { repo } from "../fixtures.ts";

const PKG = `node_modules/${STANDARD_SKILLS}`;
const T = `${PKG}/agent-workers/templates`;

const customer = (files: Record<string, string> = {}) =>
  repo({
    "package.json": "{}",
    [`${PKG}/README.md`]: "| Skill | Tier | For |\n| --- | --- | --- |\n",
    [`${T}/relays.json`]: JSON.stringify({
      helium: { description: "H.", settings: "agy.json", effort: "Use medium." },
      terra: { description: "T.", settings: "codex.toml" },
    }),
    [`${T}/relay-agent.claude.md`]: "{{name}}: {{description}}\n{{effort}}   In `{{settings}}`.\n",
    [`${T}/relay-agent.codex.toml`]: 'name = "<worker>"\n',
    ...files,
  });
const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

describe("the worker relays pkg-doctor skills renders", () => {
  it("renders the relays the repo has, and leaves its own and missing ones alone", () => {
    const root = customer({
      ".claude/agents/helium.md": "old",
      ".claude/agents/qwen4.md": "by hand",
      ".codex/agents/helium.toml": "old",
    });
    expect(skillsStatus(root)).toContain("2 link(s) or relay(s)");
    expect(read(root, ".claude/agents/helium.md")).toBe("old");
    expect(linkSkills(root)).toEqual([
      ".claude/agents/helium.md rendered from the template",
      ".codex/agents/helium.toml rendered from the template",
    ]);
    expect(read(root, ".claude/agents/helium.md")).toBe(
      "helium: H.\n   Use medium.\n\n   In `agy.json`.\n",
    );
    expect(read(root, ".codex/agents/helium.toml")).toBe('name = "helium"\n');
    expect(read(root, ".claude/agents/qwen4.md")).toBe("by hand");
    expect(existsSync(join(root, ".claude/agents/terra.md"))).toBe(false);
    expect(linkSkills(root)).toEqual([]);
  });

  it("adds a relay asked for, and refuses a worker the templates do not know", () => {
    const root = customer();
    expect(linkSkills(root, { relay: ["terra"] })).toEqual([".claude/agents/terra.md added"]);
    expect(read(root, ".claude/agents/terra.md")).toBe("terra: T.\n   In `codex.toml`.\n");
    expect(linkSkills(root, { relay: ["hydrogen"] })).toBe(
      "hydrogen is not a worker (helium, terra); nothing changed",
    );
  });
});
