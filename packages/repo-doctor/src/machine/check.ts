/**
 * The machine check: how much each agent CLI keeps on this machine, how much of it is older than the
 * days we keep, and whether the tools that can limit themselves are set to. A sibling of the
 * per-repo storage check, for folders no repo owns; run once per machine. It only reads.
 */
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import { agyHome } from "./agy.ts";
import { claudeTemp } from "./claude-temp.ts";
import { codexHome, database, oldThreads, query } from "./codex.ts";
import { cutoffOf, KEEP_DAYS, type Machine } from "./system.ts";

export type MachineRule = "machine-over-size" | "machine-retention";

export interface Place {
  readonly name: string;
  readonly path: string;
  readonly bytes: number;
  /** What of it is older than the days we keep, in words. */
  readonly old: string;
}

export interface MachineReport {
  readonly places: Place[];
  readonly findings: Finding<MachineRule>[];
}

const GIB = 2 ** 30;
export const gib = (bytes: number): string => `${(bytes / GIB).toFixed(1)} GiB`;

/** The folders measured file by file, and the size past which each is worth a look. */
const FOLDERS = (m: Machine): { name: string; paths: string[]; warn: number }[] => [
  { name: "claude sessions", paths: [join(m.home, ".claude/projects")], warn: 3 * GIB },
  { name: "claude temp", paths: [claudeTemp(m)], warn: 5 * GIB },
  { name: "codex sessions", paths: [join(codexHome(m), "sessions")], warn: 1 * GIB },
  {
    name: "agy",
    paths: [join(agyHome(m), "conversations"), join(agyHome(m), "brain")],
    warn: 3 * GIB,
  },
  { name: "grok", paths: [join(m.home, ".grok/sessions")], warn: 1 * GIB },
];
/** Codex's two history databases, by what is used inside them: the files never shrink. */
const DATABASES = ["state", "thread_history"];
const DATABASE_WARN = 3 * GIB;

/** The tools that expire their own sessions once told to: where, and the days it says now. */
const SETTINGS = (m: Machine) => [
  {
    name: "claude",
    home: join(m.home, ".claude"),
    file: join(m.home, ".claude/settings.json"),
    key: "cleanupPeriodDays",
    days: /"cleanupPeriodDays"\s*:\s*(\d+)/,
  },
  {
    name: "grok",
    home: join(m.home, ".grok"),
    file: join(m.home, ".grok/config.toml"),
    key: "[storage] cleanup_ttl_days",
    days: /^\s*cleanup_ttl_days\s*=\s*(\d+)/m,
  },
];

export function checkMachine(m: Machine): MachineReport {
  const places: Place[] = [];
  const findings: Finding<MachineRule>[] = [];
  const warn = (rule: MachineRule, path: string, message: string) =>
    findings.push({ rule, severity: "warning", path, message, fixable: false });
  const add = (place: Place, used: number, limit: number) => {
    places.push(place);
    if (used > limit)
      warn(
        "machine-over-size",
        place.path,
        `${place.name}: ${gib(used)}, over ${gib(limit)}; see \`repo-doctor machine --prune\``,
      );
  };

  for (const { name, paths, warn: limit } of FOLDERS(m)) {
    const here = paths.filter((p) => m.exists(p));
    if (here.length === 0) continue;
    const trees = here.map((p) => m.tree(p, cutoffOf(m)));
    const bytes = trees.reduce((sum, t) => sum + t.bytes, 0);
    const old = `${gib(trees.reduce((sum, t) => sum + t.oldBytes, 0))} older than ${KEEP_DAYS} days`;
    add({ name, path: here[0]!, bytes, old }, bytes, limit);
  }

  const threads = oldThreads(m, 0);
  for (const name of DATABASES) {
    const db = database(m, name);
    const pages = db && pagesOf(m, db);
    if (!pages) continue;
    const free = pages.free * pages.size;
    const bytes = pages.count * pages.size;
    const count = name === "state" && threads ? `${threads.old} threads` : "";
    const old = `${count && `${count} older than ${KEEP_DAYS} days, `}${gib(free)} free inside`;
    add({ name: `codex ${name}`, path: db, bytes, old }, bytes - free, DATABASE_WARN);
  }

  for (const { name, home, file, key, days } of SETTINGS(m)) {
    if (!m.exists(home)) continue;
    const set = Number(days.exec(m.read(file) ?? "")?.[1] ?? 0);
    if (set < 1 || set > KEEP_DAYS)
      warn(
        "machine-retention",
        file,
        `${name} keeps sessions ${set ? `${set} days` : "with no limit set here"}; set ${key} to ${KEEP_DAYS}`,
      );
  }
  return { places, findings };
}

function pagesOf(m: Machine, db: string) {
  const rows = query(m, db, "pragma page_count; pragma freelist_count; pragma page_size;");
  if (rows?.length !== 3) return undefined;
  const [count, free, size] = rows.map(([n]) => Number(n));
  return { count: count!, free: free!, size: size! };
}
