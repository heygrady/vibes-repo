import { describe, expect, it } from "vite-plus/test";
import {
  bumpOf,
  CONTENT_KINDS,
  effectiveBump,
  highest,
  isContentKind,
  nextVersion,
  parseCommit,
} from "../src/index.ts";

const bump = (message: string, content = false) => bumpOf(parseCommit("a", message)!, content);

describe("the bump policy", () => {
  it("bumps feat minor; fix, perf and revert patch; breaking major", () => {
    expect(bump("feat: x")).toBe("minor");
    expect(bump("fix: x")).toBe("patch");
    expect(bump("perf: x")).toBe("patch");
    expect(bump("revert: x")).toBe("patch");
    expect(bump("docs!: x")).toBe("major");
  });

  it("does not bump docs, refactor, test, chore, style, build or ci", () => {
    for (const type of ["docs", "refactor", "test", "chore", "style", "build", "ci"])
      expect(bump(`${type}(pkg): x`)).toBeUndefined();
  });

  it("bumps a content package (kind skills) a patch for docs; the rest of the table holds", () => {
    expect(CONTENT_KINDS).toEqual(["skills"]);
    expect(isContentKind("skills")).toBe(true);
    expect(isContentKind("ts")).toBe(false);
    expect(isContentKind(undefined)).toBe(false);
    expect(bump("docs(work-loop): x", true)).toBe("patch");
    expect(bump("feat(work-loop): x", true)).toBe("minor");
    expect(bump("docs!: x", true)).toBe("major");
    for (const type of ["refactor", "test", "chore", "style", "build", "ci"])
      expect(bump(`${type}(pkg): x`, true)).toBeUndefined();
  });

  it("takes the highest bump", () => {
    expect(highest(["patch", undefined, "minor", "patch"])).toBe("minor");
    expect(highest([undefined])).toBeUndefined();
  });

  it("at 0.x turns breaking into minor, and starts 0.0.0 at 0.1.0", () => {
    expect(effectiveBump("0.3.1", "major")).toBe("minor");
    expect(effectiveBump("0.3.1", "patch")).toBe("patch");
    expect(effectiveBump("0.0.0", "patch")).toBe("minor");
    expect(effectiveBump("1.2.0", "major")).toBe("major");
  });

  it("computes the next version", () => {
    expect(nextVersion("0.0.0", "minor")).toBe("0.1.0");
    expect(nextVersion("1.2.3", "patch")).toBe("1.2.4");
    expect(nextVersion("1.2.3", "major")).toBe("2.0.0");
    expect(() => nextVersion("1.0.0-beta.1", "patch")).toThrow(/plain/);
  });
});
