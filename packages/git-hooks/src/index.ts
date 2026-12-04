export { loadConfig } from "./config.ts";
export type { Formatter, Gate, HookConfig } from "./config.ts";
export { postCommit, preCommit, recordGates } from "./hooks.ts";
export type { HookOutcome, RanGate } from "./hooks.ts";
export { hookScript, install, type Runner, runnerCommand } from "./install.ts";
export { groupByScope, scopeOf } from "./scope.ts";
export { summarize } from "./summary.ts";
export type { GateResult } from "./gates.ts";
export { prePush } from "./pre-push.ts";
