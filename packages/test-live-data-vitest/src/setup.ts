/**
 * The Vitest setup file (`setupFiles: ["@heygrady/test-live-data-vitest/setup"]`): the fast tier
 * never reads live data (inert until the repo declares `live_data_roots`) and starts no real
 * process (on unless switched off); docs/test-live-data-vitest.md.
 */
import { afterAll, afterEach, beforeEach, inject } from "vite-plus/test";
import { startGuard, startProcessGuard } from "./session.ts";

// The keys are the repo's to provide (or not), so they are read untyped and checked.
const provided = inject as (key: string) => unknown;
const session = startGuard(process.cwd(), {
  roots: provided("live_data_roots"),
  baseline: provided("live_data_baseline"),
});

// The process guard is on unless switched off (`process_guard = false`, VIBES_TEST_PROCESS_GUARD=0).
const processes = startProcessGuard(process.cwd(), {
  on: provided("process_guard"),
  baseline: provided("process_baseline"),
});

for (const s of [session, processes]) {
  if (!s) continue;
  beforeEach((ctx) => s.begin(ctx.task));
  afterEach((ctx) => s.end(ctx.task));
  afterAll(() => {
    for (const line of s.fixedLines()) process.stderr.write(`${line}\n`);
  });
}
