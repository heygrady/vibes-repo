import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { baseline, fixWorkspaces, looseCheck, summaryLine } from "../src/index.ts";
import { ALPHA_PYPROJECT, healthyRepo } from "./fixtures.ts";

/** A repo with a folder of scripts (no manifest) and an unregistered Python package. */
function legacyRepo(config?: unknown): string {
  return healthyRepo({
    "tools/scripts/run.py": "",
    "packages/beta/pyproject.toml": ALPHA_PYPROJECT.replaceAll("alpha", "beta"),
    "packages/beta/src/beta/__init__.py": "",
    "packages/beta/tests/x.py": "",
    "packages/beta/README.md": "",
    "packages/beta/docs/x.md": "",
    ...(config === undefined ? {} : { "pkg-doctor.json": JSON.stringify(config) }),
  });
}

const shown = (root: string) => looseCheck(root).shown.map((f) => `${f.rule} ${f.path}`);
const why = { reason: "script folder", ticket: "2611-scripts" };

describe("strict mode", () => {
  it("shows every finding with the old summary line", () => {
    const loose = looseCheck(legacyRepo());
    expect(loose.shown.map((f) => f.rule)).toEqual([
      "manifest",
      "uv-member",
      "uv-root-dependency",
      "uv-source",
    ]);
    expect(summaryLine(loose)).toBe(
      "pkg-doctor: 4 error(s), 0 warning(s). See the package-doctor skill.",
    );
  });
});

describe("off", () => {
  it("turns a rule off for the paths named, with a reason and a ticket", () => {
    const root = legacyRepo({ off: [{ rule: "manifest", paths: ["tools/scripts"], ...why }] });
    expect(shown(root)).not.toContain("manifest tools/scripts");
    expect(summaryLine(looseCheck(root))).toMatch(/1 rule\(s\) off \(1 finding\(s\)\)/);
  });

  it("refuses an entry without a reason: a config error, and the rule stays on", () => {
    const root = legacyRepo({ off: [{ rule: "manifest", ticket: "2611-scripts" }] });
    expect(shown(root)).toEqual(
      expect.arrayContaining(["config pkg-doctor.json", "manifest tools/scripts"]),
    );
  });

  it("is left alone by fix: a registration turned off is not added", () => {
    const root = legacyRepo({ off: [{ rule: "uv-member", paths: ["packages/beta"], ...why }] });
    const off = looseCheck(root).off;
    fixWorkspaces(root, [], (f) => off.some((o) => o.rule === f.rule && o.path === f.path));
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).not.toMatch(/"packages\/beta"/);
  });
});

describe("baseline", () => {
  it("--init records today's findings; the check passes; a new workspace off policy fails", () => {
    const root = legacyRepo();
    expect(baseline(root, true, { ticket: "2611-adopt" }).ok).toBe(true);
    expect(summaryLine(looseCheck(root))).toBe(
      "pkg-doctor: ok; legacy: 4 baselined in 2 workspaces",
    );
    mkdirSync(join(root, "tools/new"));
    writeFileSync(join(root, "tools/new/run.py"), "");
    expect(shown(root)).toEqual(["manifest tools/new"]);
  });

  it("tightens as findings are fixed, and never adds", () => {
    const root = legacyRepo();
    baseline(root, true);
    fixWorkspaces(root, ["packages/beta"]);
    expect(baseline(root, false).message).toBe("baseline: 4 -> 1 (3 fixed)");
    expect(baseline(root, true)).toMatchObject({ ok: false });
  });
});
