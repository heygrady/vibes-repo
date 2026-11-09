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

  it("says nothing when current or with no checkout", () => {
    expect(latestFor(pin("rig-core@0.2.0"), projects("0.1.0", "0.2.0"))).toBeUndefined();
    expect(latestFor(pin("rig-core@0.1.0"), mkdtempSync(join(tmpdir(), "none-")))).toBeUndefined();
  });
});

/** A host repo `<projects>/<repo>` with a TS package `packages/<folder>` named `name`, tagged. */
function tsHost(dir: string, repo: string, folder: string, name: string, ...versions: string[]) {
  const host = join(dir, repo);
  mkdirSync(join(host, "packages", folder), { recursive: true });
  writeFileSync(join(host, "package.json"), JSON.stringify({ workspaces: ["packages/*"] }));
  writeFileSync(join(host, "packages", folder, "package.json"), JSON.stringify({ name }));
  git(host, "init", "-q", "-b", "main");
  git(host, "add", ".");
  git(host, "commit", "-q", "-m", "init");
  for (const v of versions) git(host, "tag", "-a", `${folder}@${v}`, "-m", "x");
  return host;
}

const tsPin = (name: string, target: string): Link => ({
  language: "ts",
  name,
  state: "pinned",
  target,
  manifest: "package.json",
});

describe("pinned TS drift", () => {
  it("finds the host checkout by the published name and names its newer tag", () => {
    const dir = mkdtempSync(join(tmpdir(), "drift-ts-"));
    tsHost(
      dir,
      "football-scans",
      "corpus-units",
      "@heygrady/football-scans-corpus-units",
      "0.1.0",
      "0.3.0",
    );
    const pinned = tsPin("@heygrady/football-scans-corpus-units", "^0.1.0");
    expect(latestFor(pinned, dir)).toBe("corpus-units@0.3.0");
    expect(latestFor({ ...pinned, target: "^0.3.0" }, dir)).toBeUndefined();
  });

  it("finds the standard's own tools in the standard's checkout", () => {
    const dir = mkdtempSync(join(tmpdir(), "drift-std-"));
    const standard = tsHost(
      dir,
      "vibes-repo",
      "code-rules",
      "@heygrady/code-rules",
      "0.1.0",
      "0.4.0",
    );
    const pinned = tsPin("@heygrady/code-rules", "^0.1.0");
    expect(latestFor(pinned, mkdtempSync(join(tmpdir(), "none-")), standard)).toBe(
      "code-rules@0.4.0",
    );
  });
});
