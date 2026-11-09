import {
  formatRefusal,
  REFUSALS,
  type Refusal,
  type RefusalId,
} from "./features/finish/refusals.ts";

/** A refusal raised by a command: `main` prints it and exits 1. */
export class RefusalError extends Error {
  readonly refusals: readonly Refusal[];
  constructor(refusals: readonly (Refusal | RefusalId)[], detail?: string) {
    const list = refusals.map((r) => (typeof r === "string" ? REFUSALS[r] : r));
    super(list.map(formatRefusal).join("\n") + (detail ? ` (${detail})` : ""));
    this.refusals = list;
  }
}

/** A usage problem a command finds itself: exit 2 (gunshi's own handling takes an AggregateError). */
export function usage(message: string): AggregateError {
  return new AggregateError([new Error(message)], message);
}
