import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkRepoDoctorDep, fixRepoDoctorDep } from "../../src/rules/index.ts";
import { findWorkspaceDirs } from "../../src/workspaces.ts";
import { repo } from "../fixtures.ts";

const PKG = "@heygrady/pkg-doctor";
const REPO = "@heygrady/repo-doctor";

const manifest = (root: string) =>
  JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Record<
    string,
    Record<string, string>
  >;
const check = (root: string) => checkRepoDoctorDep(root, findWorkspaceDirs(root));
const fix = (root: string) => fixRepoDoctorDep(root, findWorkspaceDirs(root));

/** A customer root pinning pkg-doctor, with the installed pkg-doctor's published manifest. */
const pinned = (spec: string, installed?: string) =>
  repo({
    "package.json": JSON.stringify({ devDependencies: { [PKG]: spec } }),
    [`node_modules/${PKG}/package.json`]: installed
      ? JSON.stringify({ name: PKG, dependencies: { [REPO]: installed } })
      : null,
  });

describe("repo-doctor-missing", () => {
  it("is silent without pkg-doctor, with repo-doctor declared, and in the repo that hosts it", () => {
    expect(check(repo({ "package.json": "{}" }))).toEqual([]);
    const both = { devDependencies: { [PKG]: "^0.9.0", [REPO]: "^0.4.0" } };
    expect(check(repo({ "package.json": JSON.stringify(both) }))).toEqual([]);
    const host = repo({
      "package.json": JSON.stringify({ devDependencies: { [PKG]: "workspace:*" } }),
      "packages/repo-doctor/package.json": JSON.stringify({ name: REPO }),
    });
    expect(check(host)).toEqual([]);
  });

  it("names the range the installed pkg-doctor depends on, with pkg-doctor's prefix, and fixes it", () => {
    const root = pinned("^0.9.0", "0.4.1");
    const [finding] = check(root);
    expect(finding).toMatchObject({
      rule: "repo-doctor-missing",
      severity: "warning",
      fixable: true,
    });
    expect(finding?.message).toContain(`"${REPO}": "^0.4.1"`);
    fix(root);
    expect(manifest(root).devDependencies).toEqual({ [PKG]: "^0.9.0", [REPO]: "^0.4.1" });
    expect(check(root)).toEqual([]);
  });

  it("warns only when the matching version is not known", () => {
    const root = pinned("^0.9.0");
    expect(check(root)).toMatchObject([{ fixable: false }]);
    fix(root);
    expect(manifest(root).devDependencies).toEqual({ [PKG]: "^0.9.0" });
  });

  it("links the repo-doctor checkout beside a linked pkg-doctor", () => {
    const checkout = repo({
      "packages/pkg-doctor/package.json": JSON.stringify({ name: PKG }),
      "packages/repo-doctor/package.json": JSON.stringify({ name: REPO }),
    });
    const root = repo({
      "package.json": JSON.stringify({
        devDependencies: { [PKG]: "*" },
        resolutions: { [PKG]: `portal:${checkout}/packages/pkg-doctor` },
      }),
    });
    const [finding] = check(root);
    expect(finding?.fixable).toBe(true);
    expect(finding?.message).toContain(`repo-doctor link ${checkout}/packages/repo-doctor`);
    fix(root);
    expect(manifest(root).devDependencies?.[REPO]).toBe("*");
    expect(manifest(root).resolutions?.[REPO]).toBe(`portal:${checkout}/packages/repo-doctor`);
  });

  it("warns only for a linked pkg-doctor with no repo-doctor beside it", () => {
    const root = repo({
      "package.json": JSON.stringify({
        devDependencies: { [PKG]: "*" },
        resolutions: { [PKG]: "portal:/nowhere/packages/pkg-doctor" },
      }),
    });
    expect(check(root)).toMatchObject([{ fixable: false }]);
  });
});
