import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { isNewer, latestFor, withDrift, type Link } from "../../src/links/index.ts";

// A fixed identity: CI runners have none, and commits and annotated tags need one.
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    stdio: "ignore",
  });

/** A `projects` folder holding a `vibes-model` checkout tagged with the given versions. */
function projects(...versions: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "drift-"));
  const host = join(dir, "vibes-model");
  mkdirSync(host);
  writeFileSync(join(host, "f"), "x");
  git(host, "init", "-q", "-b", "main");
  git(host, "add", ".");
  git(host, "commit", "-q", "-m", "init");
  for (const v of versions) git(host, "tag", "-a", `rig-core@${v}`, "-m", "x");
  return dir;
}

const pin = (tag: string): Link => ({
  language: "py",
  name: "rig-core",
  state: "pinned",
  target: "https://github.com/heygrady/vibes-model.git",
  tag,
  manifest: "pyproject.toml",
});

describe("pinned Python drift", () => {
  it("compares versions numerically", () => {
    expect(isNewer("0.10.0", "0.9.0")).toBe(true);
    expect(isNewer("0.1.0", "0.1.0")).toBe(false);
  });

  it("names the newer tag in the host's checkout", () => {
    const dir = projects("0.1.0", "0.2.0");
    expect(latestFor(pin("rig-core@0.1.0"), dir)).toBe("rig-core@0.2.0");
    expect(withDrift([pin("rig-core@0.1.0")], dir)[0]?.latest).toBe("rig-core@0.2.0");
  });

  it("says nothing when current, with no checkout, or for a TS pin", () => {
    expect(latestFor(pin("rig-core@0.2.0"), projects("0.1.0", "0.2.0"))).toBeUndefined();
    expect(latestFor(pin("rig-core@0.1.0"), mkdtempSync(join(tmpdir(), "none-")))).toBeUndefined();
    const ts: Link = { ...pin("x"), language: "ts", tag: undefined, target: "^0.1.0" };
    expect(latestFor(ts, projects("0.2.0"))).toBeUndefined();
  });
});
