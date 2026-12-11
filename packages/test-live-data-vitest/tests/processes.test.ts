import { describe, expect, it } from "vite-plus/test";
import { parseProcessTable, ProcessGuard, readProcessSettings } from "../src/processes.ts";
import { tempDir } from "./temp.ts";

describe("parseProcessTable", () => {
  it("reads the switch and the baseline from [tool.pytest.ini_options] only", () => {
    const text = `[project]\nprocess_guard = true\n\n[tool.pytest.ini_options]\nprocess_guard = false  # off\nprocess_baseline = "process-baseline.txt"\n`;
    expect(parseProcessTable(text)).toEqual({ on: false, baseline: "process-baseline.txt" });
  });

  it("refuses a switch that is not a boolean", () => {
    expect(() => parseProcessTable('[tool.pytest.ini_options]\nprocess_guard = "no"\n')).toThrow(
      /true or false/,
    );
  });
});

describe("readProcessSettings", () => {
  it("is on by default, and the environment turns it off", () => {
    const root = tempDir("processes-");
    expect(readProcessSettings(root, {}, {}).on).toBe(true);
    expect(readProcessSettings(root, {}, { VIBES_TEST_PROCESS_GUARD: "0" }).on).toBe(false);
    expect(readProcessSettings(root, { on: false }, {}).on).toBe(false);
  });
});

describe("ProcessGuard", () => {
  it("throws only during a test, and records a baselined one", () => {
    const guard = new ProcessGuard(new Set(["t > base"]));
    expect(() => guard.check("child_process.spawn")).not.toThrow();
    guard.begin("t > fast");
    expect(() => guard.check("child_process.spawn")).toThrow(/t > fast started a process/);
    expect(guard.end()).toHaveLength(1);
    guard.begin("t > base");
    guard.check("child_process.spawn");
    guard.end();
    guard.begin("t > base");
    guard.end();
    expect(guard.fixed()).toEqual([]);
  });
});
