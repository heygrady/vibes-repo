import { describe, expect, it } from "vite-plus/test";
import { checkMachine } from "../../src/machine/check.ts";
import { daysAgo, fake, type Files, ok } from "./fake.ts";

const GIB = 2 ** 30;
const kept: Files = {
  "/home/me/.claude/settings.json": { text: '{ "cleanupPeriodDays": 7 }' },
  "/home/me/.grok/config.toml": { text: "[storage]\ncleanup_ttl_days = 7\n" },
};

describe("checkMachine", () => {
  it("reports each tool's size and what is older than 7 days, and only the tools that are here", () => {
    const { machine } = fake(
      {
        ...kept,
        "/home/me/.claude/projects/p/new.jsonl": { bytes: 2 * GIB, at: daysAgo(1) },
        "/home/me/.claude/projects/p/old.jsonl": { bytes: 2 * GIB, at: daysAgo(8) },
      },
      () => undefined,
    );
    const { places, findings } = checkMachine(machine);
    expect(places).toMatchObject([{ name: "claude sessions", old: "2.0 GiB older than 7 days" }]);
    expect(findings).toMatchObject([{ rule: "machine-over-size", severity: "warning" }]);
  });

  it("judges Codex's databases by what is used inside them: the files never shrink", () => {
    const pages = (free: number) => (line: string) =>
      line.includes("pragma") ? ok(`${2 ** 20}\n${free}\n4096\n`) : ok("");
    const files = { ...kept, "/home/me/.codex/thread_history_1.sqlite": {} };
    expect(checkMachine(fake(files, pages(0)).machine).findings).toHaveLength(1);
    const drained = checkMachine(fake(files, pages(2 ** 19)).machine);
    expect(drained.findings).toEqual([]);
    expect(drained.places[0]).toMatchObject({ bytes: 4 * GIB, old: "2.0 GiB free inside" });
  });

  it("warns when a tool that can expire its sessions is not set to", () => {
    const { machine } = fake(
      {
        "/home/me/.claude/settings.json": { text: '{ "cleanupPeriodDays": 30 }' },
        "/home/me/.grok/config.toml": { text: "[cli]\n" },
      },
      () => undefined,
    );
    expect(checkMachine(machine).findings.map((f) => f.message)).toEqual([
      "claude keeps sessions 30 days; set cleanupPeriodDays to 7",
      "grok keeps sessions with no limit set here; set [storage] cleanup_ttl_days to 7",
    ]);
  });
});
