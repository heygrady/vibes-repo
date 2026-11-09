import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { createRepo } from "../../src/new-repo/create.ts";
import { link, partialLinks } from "../../src/links/index.ts";
import { checkLinks } from "../../src/rules/links.ts";
import { repo } from "../fixtures.ts";
import { TEMPLATE_FILES, templateRepo } from "../new-repo/template.ts";
import { consumer, git, pkg } from "./hosts.ts";

/**
 * A host whose doctor depends on its core by `workspace:*`, and the core on a util by
 * `workspace:^` (the pkg-doctor -> repo-doctor -> vibes-config shape); a dev-only workspace dep
 * stays in the host.
 */
function tsHost(): string {
  const root = repo({
    "package.json": JSON.stringify({ name: "host", private: true, workspaces: ["packages/*"] }),
    "packages/doctor/package.json": JSON.stringify({
      name: "@heygrady/doctor",
      dependencies: { "@heygrady/core": "workspace:*", gunshi: "^0.37" },
      devDependencies: { "@heygrady/dev-only": "workspace:*" },
    }),
    "packages/core/package.json": JSON.stringify({
      name: "@heygrady/core",
      dependencies: { "@heygrady/util": "workspace:^" },
    }),
    "packages/util/package.json": JSON.stringify({ name: "@heygrady/util" }),
    "packages/dev-only/package.json": JSON.stringify({ name: "@heygrady/dev-only" }),
  });
  git(root, "init", "-q", "-b", "main");
  return root;
}

describe("link, TS, as a set", () => {
  it("links the package's same-checkout workspace deps with it, each by its portal alone", () => {
    const host = tsHost();
    const root = consumer();
    const done = link(root, join(host, "packages/doctor"));
    expect(typeof done).not.toBe("string");
    const { resolutions, devDependencies } = pkg(root);
    expect(Object.keys(resolutions ?? {}).toSorted()).toEqual([
      "@heygrady/core",
      "@heygrady/doctor",
      "@heygrady/util",
    ]);
    expect(resolutions?.["@heygrady/util"]).toMatch(/^portal:\/.*packages\/util$/);
    expect(devDependencies).toEqual({ "vite-plus": "*", "@heygrady/doctor": "*" });
    expect(partialLinks(root)).toEqual([]);
  });
});

describe("a partial TS link", () => {
  it("is a cross-repo-link warning naming the missing deps and the link that fixes it, standing links too", () => {
    const host = tsHost();
    const doctor = join(host, "packages/doctor");
    const root = consumer();
    link(root, doctor);
    const json = pkg(root);
    delete json.resolutions?.["@heygrady/util"];
    // The host as the standard: a standing link, which findLinks leaves out, is still checked.
    writeFileSync(join(root, "package.json"), JSON.stringify(json));
    const found = checkLinks(root, realpathSync(host)).filter((f) => f.key?.startsWith("link-set"));
    expect(found).toHaveLength(2);
    expect(found.map((f) => f.key)).toEqual([
      "link-set @heygrady/doctor",
      "link-set @heygrady/core",
    ]);
    expect(found[0]).toMatchObject({ severity: "warning", rule: "cross-repo-link" });
    expect(found[0]?.message).toContain("are not: @heygrady/util");
    expect(found[0]?.message).toContain(`repo-doctor link ${realpathSync(doctor)}`);
    link(root, doctor);
    expect(checkLinks(root, realpathSync(host))).toEqual([]);
  });
});

describe("new-repo", () => {
  it("links the rest of a set the template links only in part", () => {
    const host = tsHost();
    const doctor = join(host, "packages/doctor");
    const base = JSON.parse(TEMPLATE_FILES["package.json"] ?? "{}");
    const template = templateRepo({
      "package.json": JSON.stringify({
        ...base,
        devDependencies: { ...base.devDependencies, "@heygrady/doctor": "*" },
        resolutions: { "@heygrady/doctor": `portal:${doctor}` },
      }),
    });
    const target = join(mkdtempSync(join(tmpdir(), "new-repo-set-")), "demo");
    const report = createRepo({ target, name: "acme", template, date: "2026-11-09" });
    expect(report.linked).toHaveLength(2);
    expect(Object.keys(pkg(target).resolutions ?? {}).toSorted()).toEqual([
      "@heygrady/core",
      "@heygrady/doctor",
      "@heygrady/util",
    ]);
  });
});
