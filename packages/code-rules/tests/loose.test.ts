import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  checkRepo,
  initBaseline,
  readBaseline,
  runCheck,
  summaryLine,
  tightenBaseline,
} from "../src/index.ts";
import { lines, tempRepo, write } from "./fixtures.ts";

const MAP = "| `packages/old` | legacy |\n| `packages/next` | new work |\n";

/** A repo with one 600-line file and one deep import: two errors in strict mode. */
function legacyRepo(): string {
  return tempRepo({
    "AGENTS.md": MAP,
    "packages/old/package.json": JSON.stringify({ name: "@demo/old", type: "module" }),
    "packages/old/src/index.ts": 'export { big } from "./big.ts";\n',
    "packages/old/src/big.ts": lines(600),
    "packages/next/package.json": JSON.stringify({
      name: "@demo/next",
      dependencies: { "@demo/old": "*" },
    }),
    "packages/next/src/index.ts": 'export { big } from "@demo/old/src/big.ts";\n',
  });
}

const errors = (root: string, config?: string) =>
  runCheck(root, { config }).shown.filter((v) => v.severity === "error");

describe("strict mode (no baseline, no off)", () => {
  it("reports every finding as before, with the old summary line", () => {
    const root = legacyRepo();
    const report = runCheck(root);
    expect(report.shown).toEqual(
      checkRepo(root).toSorted((a, b) => a.severity.localeCompare(b.severity)),
    );
    expect(summaryLine(report)).toBe(
      "code rules: 2 error(s), 0 warning(s). See the code-organization skill.",
    );
  });
});

describe("baseline", () => {
  it("--init records today's findings; the check then passes and counts them on one line", () => {
    const root = legacyRepo();
    expect(initBaseline(root, { ticket: "261106-adoption" }).ok).toBe(true);
    const baseline = readBaseline(join(root, "code-rules.baseline.json"), "files");
    expect(baseline).toMatchObject({
      ticket: "261106-adoption",
      ceiling: 2,
      entries: {
        "packages/old/src/big.ts": { lines: 600 },
        "packages/next/src/index.ts": { findings: ["import-boundary deep @demo/old/src/big.ts"] },
      },
    });
    const report = runCheck(root);
    expect(report.shown).toEqual([]);
    expect(summaryLine(report)).toBe("code rules: ok; legacy: 2 baselined in 2 files");
  });

  it("fails a baselined file that grows, saying by how much", () => {
    const root = legacyRepo();
    initBaseline(root);
    write(root, { "packages/old/src/big.ts": lines(610) });
    expect(errors(root).map((v) => v.message)).toEqual([
      "grew 600 -> 610 lines (the baseline only shrinks); bring it back to 600 or split it.",
    ]);
  });

  it("passes a file that shrinks, hints to tighten, and tightening lowers lines and ceiling", () => {
    const root = legacyRepo();
    initBaseline(root);
    write(root, { "packages/old/src/big.ts": lines(550) });
    expect(summaryLine(runCheck(root))).toBe(
      'code rules: ok; legacy: 2 baselined in 2 files (1 shrank; run "code-rules baseline")',
    );
    expect(tightenBaseline(root).message).toBe("baseline: 2 -> 2 (0 fixed, 1 shrank)");
    const path = join(root, "code-rules.baseline.json");
    expect(readBaseline(path, "files")?.entries["packages/old/src/big.ts"]).toEqual({ lines: 550 });
    write(root, { "packages/old/src/big.ts": lines(560) });
    expect(errors(root)).toHaveLength(1);
  });

  it("drops what was fixed and lowers the ceiling; a fixed finding that returns is new", () => {
    const root = legacyRepo();
    initBaseline(root);
    write(root, { "packages/next/src/index.ts": 'export { big } from "@demo/old";\n' });
    expect(tightenBaseline(root).message).toBe("baseline: 2 -> 1 (1 fixed, 0 shrank)");
    write(root, { "packages/next/src/index.ts": 'export { big } from "@demo/old/src/big.ts";\n' });
    expect(errors(root).map((v) => v.rule)).toEqual(["import-boundary"]);
  });

  it("fails new work: a new file over the line, a new deep import in a baselined file", () => {
    const root = legacyRepo();
    initBaseline(root);
    write(root, {
      "packages/old/src/second.ts": lines(501),
      "packages/next/src/index.ts":
        'export { big } from "@demo/old/src/big.ts";\nexport { x } from "@demo/old/src/x.ts";\n',
    });
    expect(errors(root).map((v) => `${v.path} ${v.message.split(" ")[0]}`)).toEqual([
      "packages/old/src/second.ts 501",
      'packages/next/src/index.ts "@demo/old/src/x.ts"',
    ]);
  });

  it("never adds: tightening leaves new findings failing and says so", () => {
    const root = legacyRepo();
    initBaseline(root);
    write(root, { "packages/old/src/second.ts": lines(501) });
    expect(tightenBaseline(root).message).toBe(
      "baseline: already tight at 2; 1 new finding(s) not added (fix them: the baseline only shrinks)",
    );
    expect(errors(root)).toHaveLength(1);
  });

  it("--init refuses to overwrite a baseline unless forced", () => {
    const root = legacyRepo();
    initBaseline(root);
    expect(initBaseline(root)).toMatchObject({ ok: false });
    write(root, { "packages/old/src/second.ts": lines(501) });
    expect(initBaseline(root, { force: true }).message).toMatch(
      /^baseline: 3 finding\(s\) in 3 files \(was 2\)/,
    );
  });

  it("fails a baseline edited past its ceiling", () => {
    const root = legacyRepo();
    initBaseline(root);
    const path = join(root, "code-rules.baseline.json");
    const raw = JSON.parse(readFileSync(path, "utf8")) as { files: Record<string, unknown> };
    raw.files["packages/old/src/second.ts"] = { lines: 900 };
    writeFileSync(path, JSON.stringify(raw));
    expect(errors(root).map((v) => v.rule)).toEqual(["config"]);
  });

  it("reads the config and writes the baseline elsewhere, leaving the repo untouched", () => {
    const root = legacyRepo();
    const elsewhere = tempRepo({ "code-rules.json": '{ "baseline": "debt.json" }' });
    const config = join(elsewhere, "code-rules.json");
    initBaseline(root, { config });
    expect(existsSync(join(elsewhere, "debt.json"))).toBe(true);
    expect(existsSync(join(root, "code-rules.baseline.json"))).toBe(false);
    expect(errors(root, config)).toEqual([]);
  });
});
