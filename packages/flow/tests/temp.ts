import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vite-plus/test";
import "./git-env.ts";

/**
 * The one way a test makes a temp folder (skills/test-temp-folders). Every folder is registered
 * and removed in this file's `afterAll`, which vitest runs whether the tests passed or threw; an
 * `exit` hook covers a run stopped part way.
 */
const made = new Set<string>();

function sweep(): void {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
  made.clear();
}

afterAll(sweep);
process.on("exit", sweep);

/** A new folder in the OS temp dir, named `<prefix>XXXXXX`, removed when this test file ends. */
export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.add(dir);
  return dir;
}
