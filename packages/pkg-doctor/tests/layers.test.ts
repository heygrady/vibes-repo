import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { LAYERS, layerOf, RULES, type RuleId } from "../src/index.ts";

const PKG = join(import.meta.dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "templates" ? [] : sources(path);
    return name.endsWith(".ts") ? [path] : [];
  });
}

/** The README's rule table: rule (or `a`, `b`) to its Layer column. */
function readmeLayers(): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of readFileSync(join(PKG, "README.md"), "utf8").split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 4 || !cells[1]?.startsWith("`")) continue;
    for (const rule of cells[1].matchAll(/`([a-z0-9-]+)`/g)) out.set(rule[1]!, cells[2]!);
  }
  return out;
}

describe("rule layers", () => {
  it("tags every rule repo or package", () => {
    const odd = Object.entries(LAYERS).filter(([, layer]) => !["repo", "package"].includes(layer));
    expect(odd).toEqual([]);
  });

  it("has every rule an off entry may name", () => {
    expect(RULES.filter((rule) => !(rule in LAYERS))).toEqual([]);
  });

  /** The rule ids the source of a package writes as literals. */
  const literals = (src: string): Set<string> => {
    const found = new Set<string>();
    for (const file of sources(src))
      for (const m of readFileSync(file, "utf8").matchAll(/\brule: "([a-z0-9-]+)"/g))
        found.add(m[1]!);
    return found;
  };

  it("has every rule the source writes as a literal; repo-doctor's are the repo layer", () => {
    const own = literals(join(PKG, "src"));
    const repo = literals(join(PKG, "../repo-doctor/src"));
    expect(own.size + repo.size).toBeGreaterThan(10);
    expect([...own].filter((rule) => !(rule in LAYERS))).toEqual([]);
    expect([...repo].filter((rule) => layerOf(rule as RuleId) !== "repo")).toEqual([]);
  });

  it("matches the README table, one row per workspace rule", () => {
    const table = readmeLayers();
    const workspaceRules = Object.entries(LAYERS).filter(([rule]) => !rule.startsWith("storage-"));
    // storage-* rules are the storage doctor's (docs/storage.md).
    expect(Object.fromEntries(table)).toEqual(Object.fromEntries(workspaceRules));
  });
});
