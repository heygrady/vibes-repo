import type { LogEvent } from "./log.ts";

/** What the log says is in flight. Each entry is the line that opened it. */
export interface CeremonyState {
  /** BRANCH OPEN lines with no later ceremony-done for the same branch. */
  readonly branches: readonly LogEvent[];
  /** RELEASE CEREMONY lines with no later done line for the same branch. */
  readonly ceremonies: readonly LogEvent[];
  /** HOLD lines with no later `HOLD cleared` for the same snag. */
  readonly holds: readonly LogEvent[];
  /** WORKING lines with no later `WORKING done` or newer WORKING for the same package (expired ones too). */
  readonly working: readonly LogEvent[];
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Fold events (oldest first) into what is open. `RELEASE CEREMONY done` closes both the
 * ceremony and the branch's BRANCH OPEN line: the ceremony recycles the branch. A later BRANCH OPEN
 * for the same name opens it again.
 */
export function openState(events: readonly LogEvent[]): CeremonyState {
  let branches: LogEvent[] = [];
  let ceremonies: LogEvent[] = [];
  let holds: LogEvent[] = [];
  let working: LogEvent[] = [];
  for (const e of events) {
    if (e.kind === "branch-open") branches = [...branches.filter((b) => b.text !== e.text), e];
    else if (e.kind === "ceremony")
      ceremonies = [...ceremonies.filter((c) => c.text !== e.text), e];
    else if (e.kind === "ceremony-done") {
      branches = branches.filter((b) => b.text !== e.text);
      ceremonies = ceremonies.filter((c) => c.text !== e.text);
    } else if (e.kind === "working") working = [...working.filter((w) => w.text !== e.text), e];
    else if (e.kind === "working-done") working = working.filter((w) => w.text !== e.text);
    else if (e.kind === "hold") holds = [...holds.filter((h) => !same(h.text, e.text)), e];
    else holds = holds.filter((h) => !same(h.text, e.text));
  }
  return { branches, ceremonies, holds, working };
}

/** Is a ceremony open for this branch, or for any branch when none is named? */
export function ceremonyOpen(state: CeremonyState, branch?: string): boolean {
  return state.ceremonies.some((c) => branch === undefined || c.text === branch);
}
