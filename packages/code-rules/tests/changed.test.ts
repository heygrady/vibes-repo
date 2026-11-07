import { describe, expect, it } from "vite-plus/test";
import { runCheck, summaryLine } from "../src/index.ts";
import { lines, sh, tempRepo, tsPackage, write } from "./fixtures.ts";

/** A committed repo with an oversized file nobody is touching. */
function repo(): string {
  return tempRepo(
    {
      "AGENTS.md": "`packages/a` `packages/b`",
      ...tsPackage("packages/a", "@demo/a"),
      ...tsPackage("packages/b", "@demo/b"),
      "packages/a/src/old.ts": lines(600),
    },
    { git: true },
  );
}

const paths = (root: string, options: { changed?: string; staged?: boolean }) =>
  runCheck(root, options).shown.map((v) => v.path);

describe("--changed and --staged", () => {
  it("--changed reports per-file findings only for files changed since the ref", () => {
    const root = repo();
    write(root, { "packages/b/src/new.ts": lines(501) });
    expect(paths(root, {})).toEqual(["packages/a/src/old.ts", "packages/b/src/new.ts"]);
    expect(paths(root, { changed: "HEAD" })).toEqual(["packages/b/src/new.ts"]);
    expect(summaryLine(runCheck(root, { changed: "HEAD" }))).toMatch(
      /; 1 changed file\(s\), 1 finding\(s\) elsewhere not shown\./,
    );
  });

  it("--staged sees only what is staged", () => {
    const root = repo();
    write(root, { "packages/b/src/new.ts": lines(501), "packages/b/src/other.ts": lines(501) });
    sh(root, "add", "packages/b/src/new.ts");
    expect(paths(root, { staged: true })).toEqual(["packages/b/src/new.ts"]);
  });

  it("runs repo-wide rules in full, reporting them when the change touches a manifest involved", () => {
    const root = repo();
    write(root, { "tools/t/package.json": JSON.stringify({ name: "@demo/t" }) });
    sh(root, "add", ".");
    sh(root, "-c", "user.email=t@example.com", "-c", "user.name=T", "commit", "-q", "-m", "t");
    write(root, {
      "packages/a/package.json": JSON.stringify({
        name: "@demo/a",
        dependencies: { "@demo/t": "*" },
      }),
    });
    expect(paths(root, { changed: "HEAD" })).toEqual(["packages/a"]);
    expect(runCheck(root, { changed: "HEAD" }).shown[0]?.rule).toBe("dependency-direction");
  });

  it("throws on a ref git does not know", () => {
    expect(() => runCheck(repo(), { changed: "no-such-ref" })).toThrow(
      /no-such-ref|Command failed/,
    );
  });
});
