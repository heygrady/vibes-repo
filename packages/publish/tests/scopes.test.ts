import { describe, expect, it } from "vite-plus/test";
import { allowedScopes, commitScopes, messageProblems, REPO_SCOPES } from "../src/index.ts";
import { tempDir } from "./temp.ts";
import { write } from "./fixtures.ts";

/** A repo folder: two node packages, a python member, a skills package, a kept changeset. */
function repo(hooks?: unknown): string {
  const root = tempDir("vibes-scopes-");
  write(root, "package.json", `{ "name": "demo", "private": true, "workspaces": ["skills"] }\n`);
  write(root, "packages/web/package.json", `{ "name": "@d/web", "version": "0.0.0" }\n`);
  write(root, "tools/cli/package.json", `{ "name": "@d/cli", "version": "0.0.0" }\n`);
  write(root, "packages/store/pyproject.toml", `[project]\nname = "store"\nversion = "0.0.0"\n`);
  write(root, "skills/package.json", `{ "name": "@d/skills", "version": "0.0.0" }\n`);
  write(root, "skills/work-loop/SKILL.md", "# work-loop\n");
  write(root, ".changeset/brave-lions-run.md", "---\n---\n");
  write(root, ".changeset/README.md", "# changesets\n");
  if (hooks !== undefined) write(root, "vibes-hooks.json", JSON.stringify(hooks));
  return root;
}

describe("allowedScopes (derived, not hand-listed)", () => {
  it("is the workspace folders, the skills, the kept changesets and the repo-wide scopes", () => {
    const scopes = allowedScopes(repo());
    for (const s of [
      "web",
      "cli",
      "store",
      "skills",
      "work-loop",
      "brave-lions-run",
      ...REPO_SCOPES,
    ])
      expect(scopes).toContain(s);
    expect(scopes).not.toContain("README");
  });

  it("covers every scope the tools commit with", () => {
    for (const s of ["repo", "devnotes", "version", "docs", "deps", "ci", "release", "templates"])
      expect(REPO_SCOPES).toContain(s);
  });

  it("adds a repo's extras", () => {
    expect(allowedScopes(repo(), ["brand"])).toContain("brand");
  });
});

describe("commitScopes (what vibes-hooks.json says)", () => {
  it("is on by default and by commitMsg: true", () => {
    expect(commitScopes(repo())).toContain("web");
    expect(commitScopes(repo({ commitMsg: true }))).toContain("web");
  });

  it("reads extras from commitMsg.scopes.extra", () => {
    const scopes = commitScopes(repo({ commitMsg: { scopes: { extra: ["brand", "data"] } } }));
    expect(scopes).toEqual(expect.arrayContaining(["web", "brand", "data"]));
  });

  it("is off with scopes: false, commitMsg: false or the repo's own command", () => {
    expect(commitScopes(repo({ commitMsg: { scopes: false } }))).toBeUndefined();
    expect(commitScopes(repo({ commitMsg: false }))).toBeUndefined();
    expect(
      commitScopes(repo({ commitMsg: { command: "yarn commitlint --edit" } })),
    ).toBeUndefined();
  });
});

describe("messageProblems with scopes", () => {
  const scopes = ["web", "cli", "repo", "devnotes"];
  const check = (m: string) => messageProblems(m, { scopes });

  it("passes an allowed scope, no scope, every scope of a list, and git's own messages", () => {
    for (const m of [
      "feat(web): add x",
      "feat: add x",
      "fix(web,cli): both",
      "feat(web)!: drop",
      "Merge branch 'x'",
      "fixup! feat(nope): x",
    ])
      expect({ m, p: check(m) }).toEqual({ m, p: [] });
  });

  it("names the bad scope, the nearest match and the allowed ones", () => {
    const [p, ...rest] = check("feat(wbe): add x");
    expect(rest).toEqual([]);
    expect(p).toContain('unknown scope "wbe"');
    expect(p).toContain('did you mean "web"');
    expect(p).toContain("web, cli, repo, devnotes");
  });

  it("checks each scope of a list and names only the bad ones", () => {
    const [p] = check("fix(web,zzz,qqq): x");
    expect(p).toContain('"zzz", "qqq"');
    expect(p).not.toContain("did you mean");
  });

  it("refuses an empty entry in a list", () => {
    expect(check("fix(web,): x")[0]).toContain("unknown scope");
  });

  it("does not check scopes when none are given (history, parity)", () => {
    expect(messageProblems("feat(whatever): x")).toEqual([]);
  });
});
