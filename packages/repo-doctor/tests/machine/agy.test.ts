import { describe, expect, it } from "vite-plus/test";
import { pruneAgy } from "../../src/machine/agy.ts";
import { fake, type Files, ok } from "./fake.ts";

const [A, B] = ["6be2c246-d0d1-4350-b138-434721ecfb35", "72b9f09d-fc94-40f0-9d9f-67a89edde7d2"];
const HOME = "/home/me/.gemini/antigravity-cli";
const DRY = [
  "Matched 1 main conversation(s) and 1 subagent(s) to delete (25.7 MB on disk):",
  "  ID                                       SIZE     MODIFIED    ROLE      TITLE",
  `  ${A}     20.8 MB  2026-12-14  main      An editor (25.7 MB with subagents)`,
  `  ├─ ${B}  4.9 MB   2026-12-14  subagent  (untitled)`,
  "",
  "Dry run only; no changes made.",
].join("\n");

const saved = (): Files => ({
  [`${HOME}/conversations/${A}.db`]: {},
  [`${HOME}/conversations/${B}.db`]: {},
  [`${HOME}/brain/${A}/.system_generated/logs/transcript.jsonl`]: { bytes: 2 ** 20 },
  [`${HOME}/brain/${B}/.system_generated/logs/transcript.jsonl`]: { bytes: 2 ** 20 },
  [`${HOME}/brain/${B}/scratch/plan.py`]: { bytes: 10 },
});

/** An agy that lists both conversations, and on `-y` deletes the ones named. */
function agy(files: Files, deletes: string[]) {
  return fake(files, (line) => {
    if (line.endsWith("--dry-run")) return ok(DRY);
    for (const id of deletes) delete files[`${HOME}/conversations/${id}.db`];
    return ok("Deleted");
  });
}

describe("pruneAgy", () => {
  it("only asks for a dry run without apply", () => {
    const { machine, ran, removed } = agy(saved(), [A, B]);
    expect(pruneAgy(machine, false).lines).toEqual([
      "agy: would clean. Matched 1 main conversation(s) and 1 subagent(s) to delete (25.7 MB on disk)",
    ]);
    expect(ran).toEqual(["agy conversations clean --older-than 7d --dry-run"]);
    expect(removed).toEqual([]);
  });

  it("lets agy delete, then takes the transcript copies it left and no file an agent made", () => {
    const files = saved();
    const { machine, ran } = agy(files, [A, B]);
    expect(pruneAgy(machine, true)).toEqual({
      lines: [
        "agy: deleted 2 of 2 conversations, and 2 MiB of transcript copies agy left",
        "agy: 1 brain folder(s) kept, they hold files an agent made",
      ],
      failed: false,
    });
    expect(ran.at(-1)).toBe("agy conversations clean --older-than 7d -y");
    expect(Object.keys(files)).toEqual([`${HOME}/brain/${B}/scratch/plan.py`]);
  });

  it("touches nothing of a conversation agy kept", () => {
    const files = saved();
    pruneAgy(agy(files, [A]).machine, true);
    expect(Object.keys(files).filter((f) => f.includes(B))).toHaveLength(3);
  });

  it("skips a missing agy, and reports a clean that failed", () => {
    expect(pruneAgy(fake({}, () => undefined).machine, true).failed).toBe(false);
    const broken = fake(saved(), (line) =>
      line.endsWith("--dry-run") ? ok(DRY) : { status: 1, out: "", err: "locked\n" },
    );
    expect(pruneAgy(broken.machine, true)).toEqual({
      lines: ["agy: clean failed: locked"],
      failed: true,
    });
    expect(broken.removed).toEqual([]);
  });
});
