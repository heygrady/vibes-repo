export { BASELINE, ROOTS, readDeclaration, rootPrefixes, readBaseline } from "./declaration.ts";
export type { Declaration } from "./declaration.ts";
export { Guard, LiveDataError } from "./guard.ts";
export { install } from "./patch.ts";
export { isSlow, LIVE_DATA, SLOW, startGuard, testId } from "./session.ts";
export type { Session, TaskLike } from "./session.ts";
