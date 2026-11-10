import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import {
  type OffEntry,
  applyBaseline,
  buildEntries,
  entryTotal,
  isOff,
  kindsOf,
  legacyLine,
  readBaseline,
  today,
  validateOff,
  writeBaseline,
} from "@heygrady/code-rules";
import { checkWorkspaces } from "./check.ts";
import type { Finding } from "./finding.ts";
import { packageBrands } from "./kinds/brands.ts";
import { LAYERS, type RuleId } from "./layers.ts";
import { brandRuleIds } from "./rules/brand.ts";
import { findWorkspaceDirs, manifestsOf } from "@heygrady/repo-doctor";

export const CONFIG_FILE = "pkg-doctor.json";
export const BASELINE_FILE = "pkg-doctor.baseline.json";
const ENTRIES_KEY = "workspaces";

/**
 * The rules an `off` entry or `fix --rule` may name: every rule in the README's table, as
 * `LAYERS` registers them (a hand-kept list here once missed `repo-doctor-missing`, whose fix
 * hint names `--rule`).
 */
export const RULES: readonly RuleId[] = Object.keys(LAYERS) as RuleId[];

/** The rules an `off` entry may name in the repo at `root`: `RULES` and its brands' rules. */
export function rulesFor(root: string): readonly RuleId[] {
  return [...RULES, ...brandRuleIds(packageBrands(root).brands)];
}

const FOLDER_KINDS: Readonly<Record<string, string>> = {
  apps: "app",
  packages: "package",
  tools: "tool",
};

/**
 * Loose mode for a repo with legacy debt: the findings once `pkg-doctor.json`'s `off` entries and
 * its baseline (`pkg-doctor.baseline.json`, beside the config) are applied. Without either it is
 * strict mode: every finding, as before.
 */
export interface Loose {
  /** New work and config problems: what the check prints and fails on. */
  readonly shown: Finding[];
  /** Turned off by a valid `off` entry: `fix` leaves these alone. */
  readonly off: Finding[];
  readonly offRules: number;
  readonly legacy?: string;
  /** After `off`, before the baseline (what `--init` records). */
  readonly kept: Finding[];
  readonly baselinePath: string;
}

function loadConfig(
  root: string,
  configPath?: string,
): { raw: Record<string, unknown>; path: string; label: string } {
  const path = configPath ? resolve(configPath) : join(root, CONFIG_FILE);
  const raw = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>)
    : {};
  const rel = relative(resolve(root), path);
  return { raw, path, label: rel.startsWith("..") ? path : rel };
}

export function looseCheck(root: string, only: readonly string[] = [], configPath?: string): Loose {
  const config = loadConfig(root, configPath);
  const { entries, problems } = validateOff(config.raw.off, root, config.label, rulesFor(root));
  const dirs = new Map(findWorkspaceDirs(root).map((d) => [d.dir, d]));
  const offFor = (f: Finding): boolean => {
    const w = dirs.get(f.path);
    const kinds = w ? kindsOf(manifestsOf(w), FOLDER_KINDS[f.path.split("/")[0] ?? ""] ?? "") : [];
    return entries.some((e: OffEntry) => isOff(e, f.rule, f.path, kinds));
  };
  const all = checkWorkspaces(root, only);
  const off = all.filter(offFor);
  const kept = all.filter((f) => !offFor(f));
  const baselinePath = join(
    dirname(config.path),
    typeof config.raw.baseline === "string" ? config.raw.baseline : BASELINE_FILE,
  );
  const baseline = readBaseline(baselinePath, ENTRIES_KEY);
  const configFindings: Finding[] = problems.map((p) => ({
    rule: "config",
    path: config.label,
    fixable: false,
    ...p,
  }));
  if (baseline && entryTotal(baseline.entries) > baseline.ceiling)
    configFindings.push({
      rule: "config",
      severity: "error",
      path: config.label,
      message: `the baseline holds ${entryTotal(baseline.entries)} entries, over its ceiling ${baseline.ceiling}: it only shrinks. Undo the edit.`,
      fixable: false,
    });
  // With folders named, the debt line covers only those folders; the rest is not looked at.
  const applied = baseline
    ? applyBaseline(kept, only.length > 0 ? pick(baseline.entries, only) : baseline.entries)
    : undefined;
  return {
    shown: [...configFindings, ...(applied?.fresh ?? kept)],
    off,
    offRules: entries.length,
    ...(applied && { legacy: legacyLine(applied, "workspaces", "pkg-doctor baseline") }),
    kept,
    baselinePath,
  };
}

function pick<T>(entries: Readonly<Record<string, T>>, only: readonly string[]): Record<string, T> {
  const wanted = only.map((p) => p.replace(/\/+$/, ""));
  return Object.fromEntries(Object.entries(entries).filter(([path]) => wanted.includes(path)));
}

/** `pkg-doctor: ok` or the counts, then the debt and `off` clauses. */
export function summaryLine(loose: Loose): string {
  const errors = loose.shown.filter((f) => f.severity === "error").length;
  const head =
    loose.shown.length === 0
      ? "pkg-doctor: ok"
      : `pkg-doctor: ${errors} error(s), ${loose.shown.length - errors} warning(s)`;
  const extra = [
    loose.legacy,
    loose.offRules > 0 ? `${loose.offRules} rule(s) off (${loose.off.length} finding(s))` : "",
  ].filter(Boolean);
  const tail = loose.shown.length === 0 ? "" : ". See the package-doctor skill.";
  return `${[head, ...extra].join("; ")}${tail}`;
}

export interface BaselineOptions {
  readonly config?: string;
  readonly ticket?: string;
  readonly force?: boolean;
}

/** `--init`: record today's findings (after `off`); otherwise tighten: drop what was fixed, never add. */
export function baseline(
  root: string,
  init: boolean,
  options: BaselineOptions = {},
): { ok: boolean; message: string } {
  const loose = looseCheck(root, [], options.config);
  const path = loose.baselinePath;
  const old = readBaseline(path, ENTRIES_KEY);
  if (init) {
    if (old && !options.force)
      return {
        ok: false,
        message: `${path} exists (ceiling ${old.ceiling}); "pkg-doctor baseline" tightens it, --init --force starts over.`,
      };
    // A link is a plan to pin, not debt: it stays listed.
    const entries = buildEntries(loose.kept.filter((f) => f.rule !== "cross-repo-link"));
    const ticket = options.ticket ?? old?.ticket;
    writeBaseline(path, ENTRIES_KEY, {
      created: today(),
      ...(ticket && { ticket }),
      ceiling: entryTotal(entries),
      entries,
    });
    return {
      ok: true,
      message: `baseline: ${entryTotal(entries)} finding(s) in ${Object.keys(entries).length} workspaces, written to ${path}`,
    };
  }
  if (!old)
    return {
      ok: false,
      message: `no baseline at ${path}; "pkg-doctor baseline --init" records one.`,
    };
  const applied = applyBaseline(loose.kept, old.entries);
  const entries = buildEntries(applied.matched);
  const ceiling = Math.min(old.ceiling, entryTotal(entries));
  if (ceiling === old.ceiling)
    return { ok: true, message: `baseline: already tight at ${ceiling}` };
  writeBaseline(path, ENTRIES_KEY, { ...old, ceiling, entries });
  return { ok: true, message: `baseline: ${old.ceiling} -> ${ceiling} (${applied.fixed} fixed)` };
}
