import { existsSync, readFileSync, writeFileSync } from "node:fs";

/** The fields of a finding the baseline needs (code-rules' Violation, pkg-doctor's Finding). */
export interface LooseFinding {
  readonly rule: string;
  readonly severity: "error" | "warning";
  readonly path: string;
  readonly message: string;
  readonly key?: string;
}

/** What one path owes: its length (a size finding), and every other finding by id. */
export interface BaselineEntry {
  readonly lines?: number;
  readonly findings?: readonly string[];
}

/**
 * Legacy debt recorded once, at onboarding. Baselined findings are counted, not failed; the
 * entries only shrink, and `ceiling` (the entry total when last written) never rises.
 */
export interface Baseline {
  readonly created: string;
  readonly ticket?: string;
  readonly ceiling: number;
  readonly entries: Readonly<Record<string, BaselineEntry>>;
}

/** How size findings are told apart and measured: their entry is a line count, not an id. */
export interface Sizing {
  isSize(finding: LooseFinding): boolean;
  lines(path: string): number;
}

/** `<rule> <key>`, or the rule alone: stable across message rewording. */
export function findingId(f: LooseFinding): string {
  return f.key ? `${f.rule} ${f.key}` : f.rule;
}

export function entryTotal(entries: Readonly<Record<string, BaselineEntry>>): number {
  return Object.values(entries).reduce(
    (n, e) => n + (e.lines === undefined ? 0 : 1) + (e.findings?.length ?? 0),
    0,
  );
}

/** Entries for these findings, sorted, one per path. */
export function buildEntries(
  findings: readonly LooseFinding[],
  sizing?: Sizing,
): Record<string, BaselineEntry> {
  const byPath = new Map<string, { lines?: number; findings: string[] }>();
  for (const f of findings) {
    const entry = byPath.get(f.path) ?? { findings: [] };
    if (sizing?.isSize(f)) entry.lines = sizing.lines(f.path);
    else entry.findings.push(findingId(f));
    byPath.set(f.path, entry);
  }
  return Object.fromEntries(
    [...byPath.keys()].toSorted().map((path) => {
      const { lines, findings: ids } = byPath.get(path) ?? { findings: [] };
      return [
        path,
        {
          ...(lines !== undefined && { lines }),
          ...(ids.length > 0 && { findings: ids.toSorted() }),
        },
      ];
    }),
  );
}

export interface Applied<T> {
  /** Not in the baseline: these fail (or warn) as usual. A size finding past its line count says it grew. */
  readonly fresh: T[];
  /** In the baseline: counted, not failed. */
  readonly matched: T[];
  /** Entries no finding matched any more (fixed), and files now shorter than their line count. */
  readonly fixed: number;
  readonly shrank: number;
}

/** Split findings into new work and known debt. */
export function applyBaseline<T extends LooseFinding>(
  findings: readonly T[],
  entries: Readonly<Record<string, BaselineEntry>>,
  sizing?: Sizing,
  grew?: (finding: T, from: number, to: number) => T,
): Applied<T> {
  const left = new Map(Object.entries(entries).map(([p, e]) => [p, [...(e.findings ?? [])]]));
  const fresh: T[] = [];
  const matched: T[] = [];
  let shrank = 0;
  for (const f of findings) {
    const entry = entries[f.path];
    if (sizing?.isSize(f)) {
      const now = sizing.lines(f.path);
      if (entry?.lines === undefined) fresh.push(f);
      else if (now <= entry.lines) {
        matched.push(f);
        if (now < entry.lines) shrank += 1;
      } else fresh.push(f.severity === "error" && grew ? grew(f, entry.lines, now) : f);
      continue;
    }
    const ids = left.get(f.path);
    const at = ids?.indexOf(findingId(f)) ?? -1;
    if (ids && at >= 0) {
      ids.splice(at, 1);
      matched.push(f);
    } else fresh.push(f);
  }
  const fixed = entryTotal(entries) - entryTotal(buildEntries(matched, sizing));
  return { fresh, matched, fixed, shrank };
}

/** The baseline file: sorted, one line per path, so a diff shows which file moved. */
export function formatBaseline(baseline: Baseline, entriesKey: string): string {
  const head = [`  "created": ${JSON.stringify(baseline.created)}`];
  if (baseline.ticket) head.push(`  "ticket": ${JSON.stringify(baseline.ticket)}`);
  head.push(`  "ceiling": ${baseline.ceiling}`);
  const rows = Object.entries(baseline.entries).map(
    ([path, entry]) => `    ${JSON.stringify(path)}: ${JSON.stringify(entry)}`,
  );
  const body = rows.length === 0 ? "{}" : `{\n${rows.join(",\n")}\n  }`;
  return `{\n${head.join(",\n")},\n  ${JSON.stringify(entriesKey)}: ${body}\n}\n`;
}

export function readBaseline(path: string, entriesKey: string): Baseline | undefined {
  if (!existsSync(path)) return undefined;
  const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  return {
    created: typeof raw.created === "string" ? raw.created : "",
    ...(typeof raw.ticket === "string" && { ticket: raw.ticket }),
    ceiling: Number(raw.ceiling ?? 0),
    entries: (raw[entriesKey] ?? {}) as Record<string, BaselineEntry>,
  };
}

export function writeBaseline(path: string, entriesKey: string, baseline: Baseline): void {
  writeFileSync(path, formatBaseline(baseline, entriesKey));
}

/** The one line of known debt: `legacy: 1,207 baselined in 694 files (3 fixed, 2 shrank; run "x baseline")`. */
export function legacyLine(applied: Applied<LooseFinding>, noun: string, command: string): string {
  const paths = new Set(applied.matched.map((f) => f.path)).size;
  const tight = [
    applied.fixed > 0 ? `${applied.fixed} fixed` : "",
    applied.shrank > 0 ? `${applied.shrank} shrank` : "",
  ].filter(Boolean);
  const hint = tight.length > 0 ? ` (${tight.join(", ")}; run "${command}")` : "";
  return `legacy: ${applied.matched.length.toLocaleString("en-US")} baselined in ${paths.toLocaleString("en-US")} ${noun}${hint}`;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
