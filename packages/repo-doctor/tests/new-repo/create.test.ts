import { existsSync, lstatSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { createRepo, type RepoOptions } from "../../src/new-repo/create.ts";
import { resolveKeep } from "../../src/new-repo/examples.ts";
import { status, templateRepo } from "./template.ts";

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

/** A new repo from a fresh fixture template, into a folder that does not exist yet. */
function make(options: Partial<RepoOptions> = {}) {
  const template = templateRepo();
  const target = join(mkdtempSync(join(tmpdir(), "new-repo-test-")), "demo");
  const report = createRepo({
    target,
    name: "acme-tools",
    template,
    date: "2026-11-07",
    ...options,
  });
  return { template, target, report };
}

describe("new-repo", () => {
  it("copies the template, renamed everywhere, links kept, and leaves the template alone", () => {
    const { template, target, report } = make();
    expect(report.kept).toHaveLength(6);
    expect(JSON.parse(read(target, "package.json")).name).toBe("acme-tools");
    expect(read(target, "pyproject.toml")).toContain('name = "acme-tools"');
    expect(read(target, "apps/example-app/package.json")).toContain('"@acme-tools/example-ts"');
    expect(read(target, "apps/example-app/src/summary.ts")).toContain("@acme-tools/example-ts");
    expect(read(target, "apps/example-api/src/example_api/main.py")).toContain("acme-tools-api");
    expect(read(target, "AGENTS.md")).toMatch(/^# acme-tools\n/);
    expect(lstatSync(join(target, "work-loop-link")).isSymbolicLink()).toBe(true);
    expect(existsSync(join(target, ".git"))).toBe(true);
    expect(status(template)).toBe("");
  });

  it("resets the template's history, versions and self-description", () => {
    const { target } = make({ remote: "git@example.com:me/acme.git" });
    for (const gone of ["tickets", "log", "projects"])
      expect(existsSync(join(target, ".devnotes", gone))).toBe(false);
    expect(existsSync(join(target, ".changeset/example-cli-ts.md"))).toBe(false);
    expect(existsSync(join(target, ".changeset/python"))).toBe(false);
    expect(existsSync(join(target, ".changeset/README.md"))).toBe(true);
    expect(existsSync(join(target, "packages/example-ts/CHANGELOG.md"))).toBe(false);
    expect(read(target, "packages/example-ts/package.json")).toContain('"version": "0.0.0"');
    expect(read(target, "packages/example-py/pyproject.toml")).toContain('version = "0.0.0"');
    const board = read(target, ".devnotes/board.md");
    expect(board).toContain("**Now:** started from tpl-geo @ ");
    expect(board).toContain("**Running:** nothing.");
    expect(board).not.toContain("old work");
    const track = read(target, ".devnotes/tracks/repo.md");
    expect(track).not.toContain("Template work");
    expect(track).toContain("## Backlog");
    expect(read(target, ".devnotes/README.md")).not.toContain("started from this template");
    const agents = read(target, "AGENTS.md");
    expect(agents).toContain("**To fill:** what this repo is");
    expect(agents).toContain("Pushed to `git@example.com:me/acme.git` as a backup");
    expect(agents).not.toContain("Template changes reach");
    expect(agents).toContain("## Not Claude?");
    expect(read(target, "README.md")).not.toContain("new repos start from");
    expect(read(target, "pyproject.toml")).not.toContain("monorepo template");
  });

  it("gives the new repo the operator's drop folder: its README, ignored but for it", () => {
    const { target } = make();
    expect(read(target, ".operator/README.md")).toContain("drop folder");
    const ignore = read(target, ".gitignore").split("\n");
    expect(ignore).toEqual(expect.arrayContaining(["/.operator/*", "!/.operator/README.md"]));
    expect(ignore).toContain("node_modules/");
  });

  it("drops the examples not kept, with their root registrations", () => {
    const { target, report } = make({ keep: ["ts", "py"] });
    expect(report.dropped).toEqual(["astro", "api", "cli-ts", "cli-py"]);
    for (const dir of ["apps/example-app", "apps/example-api", "tools/example-cli-ts"])
      expect(existsSync(join(target, dir))).toBe(false);
    const toml = read(target, "pyproject.toml");
    expect(toml).not.toMatch(/example-api|example-cli-py|httpx/);
    expect(toml).toContain('"packages/example-py"');
    expect(toml).toContain("example-py = { workspace = true }");
    const pkg = JSON.parse(read(target, "package.json"));
    expect(Object.keys(pkg.scripts)).not.toEqual(
      expect.arrayContaining(["dev", "dev:py", "dev:ts", "build", "check:workspaces"]),
    );
    expect(pkg.scripts.check).toBe("yarn check:ts && yarn check:rules");
    expect(pkg.scripts["test:e2e"]).toBeUndefined();
    expect(pkg.devDependencies).toEqual({});
    expect(read(target, ".yarnrc.yml")).not.toContain("packageExtensions");
    const agents = read(target, "AGENTS.md");
    expect(agents).toContain("`packages/example-ts`");
    expect(agents).not.toContain("`apps/example-app`");
    // Prose that names a removed script goes too, so `yarn check` stays green.
    expect(agents).not.toMatch(/yarn (check:workspaces|dev:py|dev)\b|Astro app/);
    expect(agents).toContain("(`yarn test:py`, `yarn check:ts`)");
    expect(agents).toContain("Node 24.");
    const readme = read(target, "README.md");
    expect(readme).not.toMatch(/example-app|^apps\/$/m);
    expect(readme).toContain("  example-ts/");
  });

  it("drops the app text with the apps: the app's check, the dev-server paragraph", () => {
    const agents = read(make({ keep: ["ts", "py"] }).target, "AGENTS.md");
    expect(agents).toContain("| `yarn check` | the gate: vp check, ruff, code-rules |");
    expect(agents).not.toMatch(/the app's check|operator owns the dev servers|Playwright/);
    expect(agents).toContain("## Packages");
  });

  it("keeps no example with --keep none: no workspaces, empty registrations, tests that pass", () => {
    const { target, report } = make({ keep: [] });
    expect(report).toMatchObject({ kept: [], added: [] });
    for (const dir of ["packages/example-ts", "packages/example-py", "apps/example-api"])
      expect(existsSync(join(target, dir))).toBe(false);
    const toml = read(target, "pyproject.toml");
    expect(toml).toMatch(/^dependencies = \[\]$/m);
    expect(toml).toMatch(/^members = \[\]$/m);
    const pkg = JSON.parse(read(target, "package.json"));
    expect(pkg.scripts["test:ts"]).toBe("vp test --passWithNoTests");
    expect(pkg.scripts["test:py"]).toBe("uv run pytest || test $? -eq 5");
  });

  it("keeps the libraries a kept example uses", () => {
    expect(resolveKeep(["astro", "cli-py"])).toEqual({
      keep: ["ts", "py", "astro", "cli-py"],
      added: ["ts", "py"],
    });
    const { target, report } = make({ keep: ["api"] });
    expect(report.kept).toEqual(["py", "api"]);
    const pkg = JSON.parse(read(target, "package.json"));
    expect(pkg.scripts.dev).toBe("yarn dev:py");
    expect(pkg.scripts["test:ts"]).toBe("vp test --passWithNoTests");
  });

  it("lists the lines that still name a dropped example or a removed script", () => {
    const template = templateRepo({ "NOTES.md": "Run `yarn build`.\nexample_app is gone.\nok\n" });
    writeFileSync(join(template, "UNTRACKED.md"), "example-app\n");
    const target = join(mkdtempSync(join(tmpdir(), "new-repo-test-")), "demo");
    const { stale } = createRepo({ target, name: "acme", template, keep: ["ts"] });
    expect(stale).toEqual(expect.arrayContaining(["NOTES.md:1", "NOTES.md:2"]));
    expect(stale).not.toContain("NOTES.md:3");
    // A line a kept script still has, describing a dropped app by its kind (Astro), is listed too.
    const api = make({ keep: ["api"] });
    const devRow = read(api.target, "AGENTS.md")
      .split("\n")
      .findIndex((l) => l.startsWith("| `yarn dev`"));
    expect(devRow).toBeGreaterThan(0);
    expect(api.report.stale).toContain(`AGENTS.md:${devRow + 1}`);
    expect(existsSync(join(target, "UNTRACKED.md"))).toBe(false);
  });

  it("refuses a used folder, a bad name and a folder inside the template", () => {
    const template = templateRepo();
    const used = mkdtempSync(join(tmpdir(), "new-repo-used-"));
    writeFileSync(join(used, "x"), "");
    expect(() => createRepo({ target: used, name: "acme", template })).toThrow(/not empty/);
    expect(() => createRepo({ target: join(used, "y"), name: "Acme", template })).toThrow(
      /lowercase/,
    );
    expect(() => createRepo({ target: join(template, "sub"), name: "acme", template })).toThrow(
      /inside the template/,
    );
  });

  it("writes nothing on a dry run", () => {
    const { target, report } = make({ dryRun: true, keep: ["ts"] });
    expect(report.dropped).toContain("api");
    expect(existsSync(target)).toBe(false);
  });

  it("makes the template's vibes.json the new repo's: a library, its apps, push with a remote", () => {
    const all = JSON.parse(
      read(make({ remote: "git@example.com:me/acme.git" }).target, "vibes.json"),
    );
    expect(all).toMatchObject({ kind: "library", publish: { push: true } });
    expect(Object.keys(all.apps)).toEqual(["apps/example-app", "apps/example-api"]);
    const libs = JSON.parse(read(make({ keep: ["ts", "py"] }).target, "vibes.json"));
    expect(libs.publish.push).toBe(false);
    expect(libs.apps).toBeUndefined();
    expect(Object.keys(libs.environments)).toEqual(["local", "ci"]);
  });
});
