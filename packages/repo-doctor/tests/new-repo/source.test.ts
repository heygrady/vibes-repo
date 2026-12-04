import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { cloneUrl, openTemplate } from "../../src/new-repo/source.ts";
import { tempDir } from "../temp.ts";
import { templateRepo } from "./template.ts";

describe("template source", () => {
  it("reads owner/repo as GitHub, a URL as given, and an existing path as local", () => {
    const cwd = tempDir("new-repo-src-");
    expect(cloneUrl("heygrady/vibes-repo-example", cwd)).toBe(
      "https://github.com/heygrady/vibes-repo-example.git",
    );
    expect(cloneUrl("git@github.com:a/b.git", cwd)).toBe("git@github.com:a/b.git");
    expect(cloneUrl("file:///x/y", cwd)).toBe("file:///x/y");
    expect(cloneUrl(cwd, cwd)).toBeUndefined();
    expect(cloneUrl(".", cwd)).toBeUndefined();
  });

  it("clones a URL into a temp checkout that release removes", () => {
    const source = openTemplate(`file://${templateRepo()}`, tempDir("new-repo-src-"));
    expect(existsSync(join(source.dir, "package.json"))).toBe(true);
    source.release();
    expect(existsSync(source.dir)).toBe(false);
  });

  it("says how to get access when the clone fails", () => {
    const missing = `file://${join(tempDir("new-repo-src-"), "absent")}`;
    expect(() => openTemplate(missing, tempDir("new-repo-src-"))).toThrow(/gh auth setup-git/);
  });
});
