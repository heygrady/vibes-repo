import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { runGate } from "../src/gates.ts";
import { tempRepo } from "./fixtures.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a gate's environment", () => {
  it("never carries the hook's git variables, so a test's own git cannot reach the real repo", async () => {
    const root = tempRepo();
    vi.stubEnv("GIT_DIR", join(root, ".git"));
    vi.stubEnv("GIT_WORK_TREE", root);
    vi.stubEnv("GIT_INDEX_FILE", join(root, ".git/index"));
    const done = await runGate(root, { name: "test", command: "env" }, 10);
    expect(done.ok).toBe(true);
    expect(done.output).toContain("VIBES_ENV=ci");
    expect(done.output).not.toMatch(/^GIT_(DIR|WORK_TREE|INDEX_FILE)=/m);
  });
});
