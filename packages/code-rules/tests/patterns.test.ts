import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  adoptBaseline,
  globToRegExp,
  isTestFile,
  patternHits,
  readBaseline,
  runCheck,
  tightenBaseline,
  validatePatterns,
} from "../src/index.ts";
import { tempRepo } from "./fixtures.ts";

/** The archive-literal guard tecmo hand-wrote, as one declared rule. */
const ARCHIVE = {
  name: "archive-literal",
  files: ["{apps,packages}/**/*.{ts,py}"],
  exclude: ["packages/paths/**"],
  match: String.raw`["'\x60]\.archive(?:/|["'\x60])`,
  count: true,
  message: "use archivePath()",
};

const rule = (extra: Record<string, unknown> = {}) => {
  const { rules, problems } = validatePatterns([{ ...ARCHIVE, ...extra }], "code-rules.json");
  expect(problems).toEqual([]);
  return rules[0]!;
};

const keys = (r: ReturnType<typeof rule>, path: string, text: string) =>
  patternHits(r, path, text).map((h) => `${h.key ?? "-"}@${h.line}`);

describe("validatePatterns", () => {
  it("reports a broken entry as a config error and keeps the good ones", () => {
    const { rules, problems } = validatePatterns(
      [
        ARCHIVE,
        { ...ARCHIVE, name: "file-size" },
        { ...ARCHIVE, name: "archive-literal" },
        { ...ARCHIVE, name: "bad-regex", match: "(" },
        { ...ARCHIVE, name: "no-files", files: [] },
        { ...ARCHIVE, name: "no-message", message: " " },
        { ...ARCHIVE, name: "bad-flags", flags: "g" },
      ],
      "code-rules.json",
    );
    expect(rules.map((r) => r.name)).toEqual(["archive-literal"]);
    expect(problems.map((p) => p.message.split(":")[0])).toEqual([
      "code-rules.json patterns[1] (file-size)",
      "code-rules.json patterns[2] (archive-literal)",
      "code-rules.json patterns[3] (bad-regex)",
      "code-rules.json patterns[4] (no-files)",
      "code-rules.json patterns[5] (no-message)",
      "code-rules.json patterns[6] (bad-flags)",
    ]);
    expect(problems.every((p) => p.severity === "error")).toBe(true);
  });
});

describe("patternHits", () => {
  it("reads code: comments and Python docstrings are blanked, strings are kept", () => {
    const r = rule();
    expect(
      keys(
        r,
        "a.ts",
        'const a = ".archive/x";\n// ".archive/y"\n/* ".archive" */\nb(".archive")\n',
      ),
    ).toEqual(["-@1", "-@4"]);
    expect(
      keys(r, "a.py", '"""see ".archive/x" """\np = Path(".archive/x")  # ".archive"\n'),
    ).toEqual(["-@2"]);
    expect(keys(rule({ in: "text" }), "a.ts", '// ".archive/y"\n')).toEqual(["-@1"]);
  });

  it("keys a finding by its match name, a `key` group, or both", () => {
    const named = rule({ match: { "label-log": "mention-labels", p44: "identity-p44" } });
    expect(keys(named, "a.ts", 'read("identity-p44");\nread("mention-labels");\n')).toEqual([
      "p44@1",
      "label-log@2",
    ]);
    const grouped = rule({ match: String.raw`\.local/(?<key>research|models)\b` });
    expect(keys(grouped, "a.ts", 'x(".local/models/a", ".local/research")\n')).toEqual([
      "models@1",
      "research@1",
    ]);
  });

  it("honours flags: `m` anchors each line", () => {
    const r = rule({ match: String.raw`^def surname\(`, flags: "m" });
    expect(keys(r, "a.py", "x = 1\ndef surname(name):\n    pass\n")).toEqual(["-@2"]);
  });
});

describe("files", () => {
  it("braces pick either word in a glob", () => {
    expect(globToRegExp("{apps,packages}/**/*.{ts,py}").test("packages/a/src/b.py")).toBe(true);
    expect(globToRegExp("{apps,packages}/**/*.{ts,py}").test("tools/a/b.ts")).toBe(false);
  });

  it("skips test files the way the guards did", () => {
    const tests = [
      "packages/a/b_test.ts",
      "packages/a/b.test.ts",
      "packages/a/tests/test_b.py",
      "packages/a/src/testing/build.ts",
      "apps/x/e2e/home.spec.ts",
      "conftest.py",
    ];
    expect(tests.filter((path) => !isTestFile(path))).toEqual([]);
    expect(isTestFile("packages/a/src/latest.ts")).toBe(false);
    expect(isTestFile("packages/a/src/contest_py.py")).toBe(false);
  });
});

/** A repo with three offenders under the rule, one excluded and one test file. */
function guarded(config: Record<string, unknown> = {}): string {
  return tempRepo(
    {
      "code-rules.json": JSON.stringify({ patterns: [ARCHIVE], ...config }),
      "packages/a/package.json": JSON.stringify({ name: "@demo/a" }),
      "packages/a/src/main.ts": 'export const a = ".archive/x" + ".archive/y";\n',
      "packages/a/src/read.py": 'P = ".archive/research"\n',
      "packages/a/src/clean.ts": "export const c = 1;\n",
      "packages/a/src/a_test.ts": 'const t = ".archive/t";\n',
      "packages/paths/package.json": JSON.stringify({ name: "@demo/paths" }),
      "packages/paths/src/paths.ts": 'export const ARCHIVE = ".archive";\n',
      "AGENTS.md": "| `packages/a` | a |\n| `packages/paths` | paths |\n",
    },
    { git: true },
  );
}

const shown = (root: string) =>
  runCheck(root).shown.map((v) => `${v.rule} ${v.path} ${v.key ?? ""}`.trim());

describe("pattern rules in the check and the baseline", () => {
  it("reports each match as a finding of the declared rule", () => {
    expect(shown(guarded())).toEqual([
      "archive-literal packages/a/src/main.ts",
      "archive-literal packages/a/src/main.ts",
      "archive-literal packages/a/src/read.py",
    ]);
  });

  it("--adopt records today's offenders once; a new one fails; a deleted file drops out", () => {
    const root = guarded();
    const adopted = adoptBaseline(root, "archive-literal", { ticket: "261210-port" });
    expect(adopted).toMatchObject({ ok: true });
    expect(adopted.message).toContain("3 finding(s) in 2 files; ceiling 0 -> 3");
    expect(adoptBaseline(root, "archive-literal").ok).toBe(false);
    expect(shown(root)).toEqual([]);

    writeFileSync(join(root, "packages/a/src/clean.ts"), 'export const c = ".archive/z";\n');
    writeFileSync(
      join(root, "packages/a/src/main.ts"),
      'export const a = ".archive/x" + ".archive/y" + ".archive/w";\n',
    );
    expect(shown(root)).toEqual([
      "archive-literal packages/a/src/clean.ts",
      "archive-literal packages/a/src/main.ts",
    ]);

    writeFileSync(join(root, "packages/a/src/clean.ts"), "export const c = 1;\n");
    writeFileSync(join(root, "packages/a/src/main.ts"), 'export const a = ".archive/x";\n');
    rmSync(join(root, "packages/a/src/read.py"));
    expect(runCheck(root).legacy).toContain('2 fixed; run "code-rules baseline"');
    expect(tightenBaseline(root).message).toBe("baseline: 3 -> 1 (2 fixed, 0 shrank)");
    expect(readBaseline(join(root, "code-rules.baseline.json"), "files")?.entries).toEqual({
      "packages/a/src/main.ts": { findings: ["archive-literal"] },
    });
  });

  it("an `off` entry may name a pattern rule and, with `keys`, only some of its matches", () => {
    const root = guarded({
      patterns: [{ ...ARCHIVE, match: { research: String.raw`\.archive/research`, any: 'x"' } }],
      off: [
        {
          rule: "archive-literal",
          paths: ["packages/a/src/read.py"],
          keys: ["research"],
          reason: "the builder",
          ticket: "261210-port",
        },
      ],
    });
    expect(shown(root)).toEqual(["archive-literal packages/a/src/main.ts any"]);
  });

  it("a broken rule is a config error and the baseline commands wait for the fix", () => {
    const root = guarded({ patterns: [{ ...ARCHIVE, match: "(" }] });
    expect(shown(root)).toEqual(["config code-rules.json"]);
    expect(adoptBaseline(root, "archive-literal").ok).toBe(false);
    expect(tightenBaseline(root).message).toContain("broken pattern rule");
    expect(readFileSync(join(root, "code-rules.json"), "utf8")).toContain('"match":"("');
  });
});
