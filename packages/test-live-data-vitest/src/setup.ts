/**
 * The Vitest setup file (`setupFiles: ["@heygrady/test-live-data-vitest/setup"]`): the fast tier
 * never reads live data (docs/test-live-data-vitest.md). Inert until the repo declares
 * `live_data_roots`.
 */
import { afterAll, afterEach, beforeEach, inject } from "vite-plus/test";
import { startGuard } from "./session.ts";

// The keys are the repo's to provide (or not), so they are read untyped and checked.
const provided = inject as (key: string) => unknown;
const session = startGuard(process.cwd(), {
  roots: provided("live_data_roots"),
  baseline: provided("live_data_baseline"),
});

if (session) {
  beforeEach((ctx) => session.begin(ctx.task));
  afterEach((ctx) => session.end(ctx.task));
  afterAll(() => {
    for (const line of session.fixedLines()) process.stderr.write(`${line}\n`);
  });
}
