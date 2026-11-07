import { existsSync } from "node:fs";
import {
  type Applied,
  type Baseline,
  type Sizing,
  applyBaseline,
  buildEntries,
  entryTotal,
  legacyLine,
  readBaseline,
  today,
  writeBaseline,
} from "./baseline.ts";
import { changedFiles, inChange, stagedFiles } from "./changed.ts";
import { type Scan, scanRepo } from "./check.ts";
import { type CodeRulesConfig, loadConfig } from "./config.ts";
import { isOff, kindsOf, validateOff } from "./off.ts";
import { SIZE_KEY } from "./rules/index.ts";
import { lineCount } from "./sources.ts";
import type { Violation } from "./violation.ts";
import { workspaceOf } from "./workspaces.ts";

/** The rules an `off` entry may name. */
export const RULES: readonly string[] = [
  "file-size",
  "re-exports",
  "bucket-name",
  "single-module-folder",
  "import-boundary",
  "dependency-direction",
  "ownership-map",
  "agents-md",
  "root-scripts",
  "root-fanout",
  "cross-repo-link",
];

const ENTRIES_KEY = "files";

export interface CheckOptions {
  /** A config file elsewhere (the repo is not written to). */
  readonly config?: string;
  /** Report per-file findings only for files changed since this ref (merge-base) or staged. */
  readonly changed?: string;
  readonly staged?: boolean;
}

/** What a check prints and fails on, and the one line of known debt. */
export interface CheckReport {
  /** New work and config problems, errors first: what the check prints. */
  readonly shown: Violation[];
  readonly legacy?: string;
  readonly off: { readonly rules: number; readonly findings: number };
  /** Findings left out because they are outside the change (with --changed or --staged). */
  readonly outside?: { readonly findings: number; readonly files: number };
}

interface Prepared {
  readonly config: CodeRulesConfig;
  readonly scan: Scan;
  readonly problems: Violation[];
  /** Findings once `off` entries are applied. */
  readonly kept: Violation[];
  readonly offRules: number;
  readonly offFindings: number;
  readonly sizing: Sizing;
}

function prepare(root: string, configPath?: string): Prepared {
  const config = loadConfig(root, configPath);
  const scan = scanRepo(root, config);
  const { entries, problems } = validateOff(config.off, root, config.label, RULES);
  const kept = scan.violations.filter((v) => {
    const w = workspaceOf(v.path, scan.workspaces);
    const kinds = w ? kindsOf(w.manifests ?? [], w.kind) : [];
    return !entries.some((e) => isOff(e, v.rule, v.path, kinds));
  });
  const lines = new Map(scan.files.map((f) => [f.path, lineCount(f.text)]));
  return {
    config,
    scan,
    problems: problems.map((p) => ({ rule: "config", path: config.label, ...p })),
    kept,
    offRules: entries.length,
    offFindings: scan.violations.length - kept.length,
    sizing: {
      isSize: (f) => f.rule === "file-size" && f.key === SIZE_KEY,
      lines: (path) => lines.get(path) ?? 0,
    },
  };
}

const grew = (v: Violation, from: number, to: number): Violation => ({
  ...v,
  message: `grew ${from} -> ${to} lines (the baseline only shrinks); bring it back to ${from} or split it.`,
});

function ceilingProblem(baseline: Baseline, label: string): Violation[] {
  const total = entryTotal(baseline.entries);
  if (total <= baseline.ceiling) return [];
  return [
    {
      rule: "config",
      severity: "error",
      path: label,
      message: `the baseline holds ${total} entries, over its ceiling ${baseline.ceiling}: it only shrinks. Undo the edit.`,
    },
  ];
}

export function runCheck(root: string, options: CheckOptions = {}): CheckReport {
  const p = prepare(root, options.config);
  const baseline = readBaseline(p.config.baselinePath, ENTRIES_KEY);
  const applied: Applied<Violation> | undefined = baseline
    ? applyBaseline(p.kept, baseline.entries, p.sizing, grew)
    : undefined;
  let fresh = [
    ...p.problems,
    ...(baseline ? ceilingProblem(baseline, p.config.label) : []),
    ...(applied?.fresh ?? p.kept),
  ];
  let outside: CheckReport["outside"];
  if (options.changed !== undefined || options.staged) {
    const files = options.staged ? stagedFiles(root) : changedFiles(root, options.changed ?? "");
    const set = new Set(files);
    const inside = fresh.filter((v) => inChange(v, set, p.scan.workspaces, p.scan.ownershipDoc));
    outside = { findings: fresh.length - inside.length, files: files.length };
    fresh = inside;
  }
  return {
    shown: fresh.toSorted((a, b) => a.severity.localeCompare(b.severity)),
    ...(applied && { legacy: legacyLine(applied, "files", "code-rules baseline") }),
    off: { rules: p.offRules, findings: p.offFindings },
    ...(outside && { outside }),
  };
}

function scopeClause(outside: NonNullable<CheckReport["outside"]>): string {
  const hidden = outside.findings > 0 ? `, ${outside.findings} finding(s) elsewhere not shown` : "";
  return `${outside.files} changed file(s)${hidden}`;
}

/** `code rules: ok` or the counts, then the debt and scope clauses loose mode adds. */
export function summaryLine(report: CheckReport): string {
  const errors = report.shown.filter((v) => v.severity === "error").length;
  const warnings = report.shown.length - errors;
  const head =
    report.shown.length === 0
      ? "code rules: ok"
      : `code rules: ${errors} error(s), ${warnings} warning(s)`;
  const extra = [
    report.legacy,
    report.off.rules > 0
      ? `${report.off.rules} rule(s) off (${report.off.findings} finding(s))`
      : "",
    report.outside ? scopeClause(report.outside) : "",
  ].filter(Boolean);
  const tail = report.shown.length === 0 ? "" : ". See the code-organization skill.";
  return `${[head, ...extra].join("; ")}${tail}`;
}

export interface BaselineOptions {
  readonly config?: string;
  readonly ticket?: string;
  readonly force?: boolean;
}

export interface BaselineResult {
  readonly ok: boolean;
  readonly message: string;
}

/** Record today's findings (after `off`) as the debt, once, at onboarding. */
export function initBaseline(root: string, options: BaselineOptions = {}): BaselineResult {
  const p = prepare(root, options.config);
  const path = p.config.baselinePath;
  const old = readBaseline(path, ENTRIES_KEY);
  if (old && !options.force)
    return {
      ok: false,
      message: `${path} exists (ceiling ${old.ceiling}); "code-rules baseline" tightens it, --init --force starts over.`,
    };
  // A link is a plan to publish and unlink, not debt: it stays listed.
  const debt = p.kept.filter((v) => v.rule !== "cross-repo-link");
  const entries = buildEntries(debt, p.sizing);
  const ceiling = entryTotal(entries);
  const ticket = options.ticket ?? old?.ticket;
  writeBaseline(path, ENTRIES_KEY, {
    created: today(),
    ...(ticket && { ticket }),
    ceiling,
    entries,
  });
  const was = old ? ` (was ${old.ceiling})` : "";
  return {
    ok: true,
    message: `baseline: ${ceiling} finding(s) in ${Object.keys(entries).length} files${was}, written to ${path}`,
  };
}

/** Lower line counts to today's and drop what was fixed; never add. The ceiling follows down. */
export function tightenBaseline(root: string, options: BaselineOptions = {}): BaselineResult {
  const p = prepare(root, options.config);
  const path = p.config.baselinePath;
  const old = existsSync(path) ? readBaseline(path, ENTRIES_KEY) : undefined;
  if (!old)
    return {
      ok: false,
      message: `no baseline at ${path}; "code-rules baseline --init" records one.`,
    };
  const applied = applyBaseline(p.kept, old.entries, p.sizing, grew);
  const entries = buildEntries(applied.matched, p.sizing);
  const ceiling = Math.min(old.ceiling, entryTotal(entries));
  const changed =
    ceiling !== old.ceiling || JSON.stringify(entries) !== JSON.stringify(old.entries);
  if (changed) writeBaseline(path, ENTRIES_KEY, { ...old, ceiling, entries });
  const fresh = applied.fresh.length;
  const left =
    fresh > 0 ? `; ${fresh} new finding(s) not added (fix them: the baseline only shrinks)` : "";
  return {
    ok: true,
    message: changed
      ? `baseline: ${old.ceiling} -> ${ceiling} (${applied.fixed} fixed, ${applied.shrank} shrank)${left}`
      : `baseline: already tight at ${ceiling}${left}`,
  };
}
