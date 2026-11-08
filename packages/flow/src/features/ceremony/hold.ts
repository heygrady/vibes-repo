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

/** Clear the hold with this snag text; refuses when none is open. */
export function unhold(root: string, snag: string, now = new Date()): string {
  const open = openState(readEvents(root)).holds;
  if (!open.some((h) => h.text.toLowerCase() === snag.trim().toLowerCase()))
    throw new RefusalError(["no-hold"], snag);
  const line = holdClearedLine(snag.trim());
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
