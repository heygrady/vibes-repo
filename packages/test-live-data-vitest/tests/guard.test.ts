import { Buffer } from "node:buffer";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { Guard, LiveDataError } from "../src/guard.ts";
import { isSlow, testId, type TaskLike } from "../src/session.ts";

describe("Guard.isLive", () => {
  const guard = new Guard(["/drive/store"]);

  it("matches a root and what is under it, not a sibling sharing its prefix", () => {
    expect(guard.isLive("/drive/store")).toBe(true);
    expect(guard.isLive("/drive/store/a/b.parquet")).toBe(true);
    expect(guard.isLive("/drive/store/../store/x")).toBe(true);
    expect(guard.isLive("/drive/store2/x")).toBe(false);
  });

  it("reads strings, Buffers and file URLs, and ignores descriptors", () => {
    expect(guard.isLive(Buffer.from("/drive/store/x"))).toBe(true);
    expect(guard.isLive(pathToFileURL("/drive/store/x"))).toBe(true);
    expect(guard.isLive(3)).toBe(false);
  });
});

describe("Guard.check", () => {
  it("does nothing between tests", () => {
    expect(() => new Guard(["/drive"]).check("/drive/x", "fs.stat")).not.toThrow();
  });

  it("throws during a test and keeps the hit for teardown", () => {
    const guard = new Guard(["/drive"]);
    guard.begin("a.test.ts > reads");
    expect(() => guard.check("/drive/x", "fs.stat")).toThrow(LiveDataError);
    expect(guard.end()).toHaveLength(1);
  });

  it("records a baselined test instead of failing it", () => {
    const guard = new Guard(["/drive"], new Set(["a > reads", "a > clean"]));
    guard.begin("a > reads");
    guard.check("/drive/x", "fs.stat");
    expect(guard.end()).toEqual([]);
    guard.begin("a > clean");
    guard.end();
    expect(guard.fixed()).toEqual(["a > clean"]);
  });
});

describe("test ids and tiers", () => {
  const file = { filepath: "/repo/pkg/tests/a.test.ts" };
  const task: TaskLike = {
    name: "reads",
    file,
    suite: { name: "inner", suite: { name: "outer", suite: file } },
  };

  it("names the file from the repo root, then the suites and the test", () => {
    expect(testId("/repo", task)).toBe("pkg/tests/a.test.ts > outer > inner > reads");
  });

  it("knows the slow tier by file name, project or tag", () => {
    expect(isSlow(task)).toBe(false);
    expect(isSlow({ ...task, file: { filepath: "/r/a.slow_test.ts" } })).toBe(true);
    expect(isSlow({ ...task, file: { filepath: "/r/a.slow.test.ts" } })).toBe(true);
    expect(isSlow({ ...task, file: { filepath: "/r/a.ts", projectName: "slow" } })).toBe(true);
    expect(isSlow({ ...task, tags: ["slow"] })).toBe(true);
  });
});
