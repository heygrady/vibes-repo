import { RefusalError } from "../../errors.ts";
import {
  appendLine,
  ceremonyDoneLine,
  clockOf,
  holdClearedLine,
  holdLine,
  readEvents,
} from "./log.ts";
import { openState } from "./state.ts";

/** A known snag, written to today's log. While it is open the merge is refused. */
export function hold(root: string, snag: string, now = new Date()): string {
  const line = holdLine(snag.trim(), clockOf(now));
  appendLine(root, line, now);
  return line;
}

/**
 * Clear the hold with this snag text, or the one open hold it starts (ignoring case), so the
 * short form a refusal names works. None, or several, is refused with the open holds listed.
 */
export function unhold(root: string, snag: string, now = new Date()): string {
  const open = openState(readEvents(root)).holds.map((h) => h.text);
  const want = snag.trim().toLowerCase();
  const exact = open.filter((t) => t.toLowerCase() === want);
  const matches = exact.length > 0 ? exact : open.filter((t) => t.toLowerCase().startsWith(want));
  const quoted = (list: readonly string[]) => list.map((t) => `"${t}"`).join("; ");
  if (matches.length !== 1)
    throw new RefusalError(
      ["no-hold"],
      matches.length > 1
        ? `"${snag.trim()}": ${matches.length} match: ${quoted(matches)}; pass more of the snag`
        : `"${snag.trim()}"; open holds: ${open.length ? quoted(open) : "none"}`,
    );
  const line = holdClearedLine(exact.length > 0 ? snag.trim() : matches[0]!);
  appendLine(root, line, now);
  return line;
}

/**
 * Write the late done line for a branch that merged without one, so nobody edits the log by hand.
 * It closes the branch's BRANCH OPEN (and any ceremony) the same way a ceremony's done line does.
 */
export function closeBranch(root: string, branch: string, now = new Date()): string {
  const open = openState(readEvents(root));
  if (![...open.branches, ...open.ceremonies].some((e) => e.text === branch))
    throw new Error(`no open BRANCH OPEN or RELEASE CEREMONY line for ${branch}`);
  const line = ceremonyDoneLine(branch, `closed late by vibes-flow at ${clockOf(now)}`);
  appendLine(root, line, now);
  return line;
}
