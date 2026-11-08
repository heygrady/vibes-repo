import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

/** Where the day's log lives, relative to the repo root. */
export const LOG_DIR = ".devnotes/log";

export type LogEventKind = "branch-open" | "ceremony" | "ceremony-done" | "hold" | "hold-cleared";

/** One flow line in a day's log. `text` is the branch for branch and ceremony lines, the snag for holds. */
export interface LogEvent {
  readonly kind: LogEventKind;
  /** `YYYY-MM-DD`, from the file name. */
  readonly date: string;
  /** 1-based line in that file. */
  readonly line: number;
  readonly text: string;
  /** The `HH:MM` the line carries, when it has one. */
  readonly time?: string;
  /** BRANCH OPEN only: what the branch is for. */
  readonly what?: string;
}

const TIME = /\b([01]\d|2[0-3]):[0-5]\d\b/;
const BRANCH = String.raw`([^\s,;():]+)`;

/**
 * The line shapes the repos already write (github-mode.md), plus the new hold pair:
 *
 * - `- BRANCH OPEN: <branch>, <what>, HH:MM; agents commit here, ...`
 * - `- RELEASE CEREMONY: <branch>, HH:MM, about N min.`
 * - `- RELEASE CEREMONY done: <branch> -> main (...)` or `- RELEASE CEREMONY done, HH:MM: <branch> ...`
 * - `- HOLD: <snag>, HH:MM` and `- HOLD cleared: <snag>`
 *
 * Retroactive notes, pointers and "waiting" lines do not match: they are prose about other
 * lines, not state.
 */
const PATTERNS: readonly { kind: LogEventKind; re: RegExp }[] = [
  { kind: "branch-open", re: new RegExp(String.raw`^-\s+BRANCH OPEN:\s+${BRANCH}(.*)$`) },
  {
    kind: "ceremony-done",
    re: new RegExp(String.raw`^-\s+RELEASE CEREMONY done(?:,\s*\d\d:\d\d)?:\s+${BRANCH}(.*)$`),
  },
  { kind: "ceremony", re: new RegExp(String.raw`^-\s+RELEASE CEREMONY:\s+${BRANCH}(.*)$`) },
  { kind: "hold-cleared", re: /^-\s+HOLD cleared:\s+(.+?)\s*$/ },
  { kind: "hold", re: /^-\s+HOLD:\s+(.+?)\s*$/ },
];

/** The flow events in one day's log text, in line order. */
export function parseLog(text: string, date: string): LogEvent[] {
  const events: LogEvent[] = [];
  text.split("\n").forEach((raw, i) => {
    for (const { kind, re } of PATTERNS) {
      const m = re.exec(raw);
      if (!m) continue;
      if (kind === "hold" || kind === "hold-cleared") {
        // A hold line ends with its time (`, HH:MM`); the snag is the rest.
        const tail = /^(.*?)(?:,\s*((?:[01]\d|2[0-3]):[0-5]\d))?$/.exec(m[1]!.replace(/\.$/, ""));
        const snag = (tail?.[1] ?? m[1]!).trim();
        events.push({ kind, date, line: i + 1, text: snag, time: tail?.[2] ? tail[2] : undefined });
      } else {
        const time = TIME.exec(m[2] ?? "")?.[0];
        const what =
          kind === "branch-open"
            ? /^,\s*(.*?),\s*\d\d:\d\d(?:;.*)?$/.exec(m[2] ?? "")?.[1]
            : undefined;
        events.push({ kind, date, line: i + 1, text: m[1]!, time, what });
      }
      return;
    }
  });
  return events;
}

/** `YYYY-MM-DD` for a date, in local time (the log is the day on the operator's clock). */
export function dayOf(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** `HH:MM` on the local clock. */
export function clockOf(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export interface ReadOptions {
  /** How many of the newest day files to read; a branch can stay open for days. Default 7. */
  readonly days?: number;
}

/** The flow events in the newest day logs, oldest first. A missing log folder is no events. */
export function readEvents(root: string, options: ReadOptions = {}): LogEvent[] {
  const dir = join(root, LOG_DIR);
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
    .sort()
    .slice(-(options.days ?? 7));
  return files.flatMap((f) => parseLog(readFileSync(join(dir, f), "utf8"), f.slice(0, -3)));
}

/** Append one line to today's log, creating the file with its heading when it is new. */
export function appendLine(root: string, line: string, now: Date = new Date()): string {
  const dir = join(root, LOG_DIR);
  mkdirSync(dir, { recursive: true });
  const date = dayOf(now);
  const file = join(dir, `${date}.md`);
  if (!existsSync(file)) writeFileSync(file, `# ${date}\n\n`);
  const body = readFileSync(file, "utf8");
  appendFileSync(file, `${body.endsWith("\n") ? "" : "\n"}${line}\n`);
  return file;
}

export const branchOpenLine = (branch: string, what: string, time: string): string =>
  `- BRANCH OPEN: ${branch}, ${what}, ${time}; agents commit here, release ceremony announced before merge.`;
export const ceremonyLine = (branch: string, time: string, minutes: number): string =>
  `- RELEASE CEREMONY: ${branch}, ${time}, about ${minutes} min.`;
export const ceremonyDoneLine = (branch: string, detail = ""): string =>
  `- RELEASE CEREMONY done: ${branch} -> main${detail ? ` (${detail})` : ""}. No feature branch open.`;
export const holdLine = (snag: string, time: string): string => `- HOLD: ${snag}, ${time}`;
export const holdClearedLine = (snag: string): string => `- HOLD cleared: ${snag}`;
