import { existsSync } from "node:fs";
import { join } from "node:path";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { usage } from "../../errors.ts";
import { scopeOf } from "../commit/groups.ts";
import {
  appendLine,
  clockOf,
  dayOf,
  readEvents,
  type LogEvent,
  workingDoneLine,
  workingLine,
} from "../ceremony/log.ts";
import { openState } from "../ceremony/state.ts";

/**
 * A declaration that a session is working in a package (owner, 2026-12-04: "It might be enough to
 * declare what package you're actively working on so that the mystery is more easily solved").
 * The unit is the commit group (a workspace folder or `skills/<name>`): what `status` lists dirty
 * paths under and what a commit pass commits. While it is live, `status` shows it beside that
 * package's dirty files, a whole-tree `commit --plan` leaves the package out, and a GitHub-mode
 * ceremony does not refuse to start over its dirty files. It lapses at `until`, or on `--done`.
 */
export interface Working {
  /** The package: a commit group id. */
  readonly pkg: string;
  /** Local `YYYY-MM-DDTHH:MM`. */
  readonly until: string;
  /** Who and why (a ticket, a session), as written. */
  readonly note: string;
}

const local = (now: Date) => `${dayOf(now)}T${clockOf(now)}`;

/** `30m`, `2h`, `1d` (or a sum, `1h30m`) in minutes; undefined when it does not read. */
export function parseDuration(text: string): number | undefined {
  const t = text.trim().toLowerCase();
  if (!/^(\d+[mhd])+$/.test(t)) return undefined;
  let minutes = 0;
  for (const [, n, u] of t.matchAll(/(\d+)([mhd])/g))
    minutes += Number(n) * (u === "m" ? 1 : u === "h" ? 60 : 1440);
  return minutes > 0 ? minutes : undefined;
}

/** The declarations whose time has not run out, oldest first. */
export function liveWorking(root: string, now = new Date()): Working[] {
  return openState(readEvents(root))
    .working.filter((e: LogEvent) => e.until !== undefined && e.until > local(now))
    .map((e) => ({ pkg: e.text, until: e.until!, note: e.what ?? "" }));
}

/** `packages/x until 16:30 (note)`: the time alone when it is today's. */
export function formatWorking(w: Working, now = new Date()): string {
  const at = w.until.startsWith(dayOf(now)) ? w.until.slice(11) : w.until.replace("T", " ");
  return `${w.pkg} until ${at}${w.note ? ` (${w.note})` : ""}`;
}

/**
 * The package as its commit group id, or a usage error. `repo` and `devnotes` are everyone's
 * (the root, the log every session writes): a declaration there would keep every session's lines
 * out of the commit passes, so they cannot be declared.
 */
export function packageId(root: string, name: string): string {
  const p = name
    .trim()
    .replace(/^(\.\/)+/, "")
    .replace(/\/+$/, "");
  const dirs = findWorkspaceDirs(root).map((d) => d.dir);
  const { id } = scopeOf(`${p}/x`, dirs);
  const real = id === p && existsSync(join(root, p));
  if (!real)
    throw usage(
      `${name}: not a package (a workspace folder or skills/<name>); repo and devnotes are everyone's`,
    );
  return id;
}

/** Declare (or renew) work in a package for `minutes`; returns the log line. */
export function declareWorking(
  root: string,
  name: string,
  minutes: number,
  note: string,
  now = new Date(),
): string {
  const pkg = packageId(root, name);
  if (!note.trim())
    throw usage('say who and why: vibes-flow working <package> --for 2h "<ticket>: <why>"');
  const until = local(new Date(now.getTime() + minutes * 60_000));
  const line = workingLine(pkg, until, note.trim(), dayOf(now));
  appendLine(root, line, now);
  return line;
}

/** End a declaration; refused (usage) when none is open for the package. */
export function doneWorking(root: string, name: string, now = new Date()): string {
  const pkg = packageId(root, name);
  if (!openState(readEvents(root)).working.some((w) => w.text === pkg))
    throw usage(`${pkg}: no WORKING line is open for it`);
  const line = workingDoneLine(pkg);
  appendLine(root, line, now);
  return line;
}
