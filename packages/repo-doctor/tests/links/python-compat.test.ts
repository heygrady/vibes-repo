import { describe, expect, it } from "vite-plus/test";
import { admits, pythonFloor } from "../../src/links/python-compat.ts";
import { repo } from "../fixtures.ts";

describe("python-compat", () => {
  it("reads a requires-python specifier the way uv locks: the consumer's floor must be admitted", () => {
    expect(admits(">=3.13", "3.12")).toBe(false);
    expect(admits(">=3.11", "3.12")).toBe(true);
    expect(admits(">=3.11,<3.14", "3.14")).toBe(false);
    expect(admits("~=3.12", "3.15")).toBe(true);
    expect(admits("==3.12.*", "3.12.4")).toBe(true);
  });

  it("takes the floor from the root's requires-python, else .python-version", () => {
    expect(
      pythonFloor(repo({ "pyproject.toml": '[project]\nrequires-python = ">=3.12,<3.14"\n' })),
    ).toBe("3.12");
    expect(
      pythonFloor(repo({ "pyproject.toml": "[project]\n", ".python-version": "3.15\n" })),
    ).toBe("3.15");
  });
});
