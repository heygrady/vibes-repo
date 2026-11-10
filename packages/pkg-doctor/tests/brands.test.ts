import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { readKind } from "@heygrady/repo-doctor";
import {
  checkWorkspaces,
  createWorkspace,
  knownKinds,
  layerOf,
  looseCheck,
  makeableKinds,
} from "../src/index.ts";
import { healthyRepo, VIBES_JSON } from "./fixtures.ts";

const FIXTURE = join(import.meta.dirname, "brand-fixture");

/** A healthy repo that declares `brands` in vibes.json; `install` links the fixture brand in. */
function brandRepo(brands: string[], install = true, extra: Record<string, string> = {}): string {
  const vibes = JSON.stringify({ ...JSON.parse(VIBES_JSON), brands });
  const root = healthyRepo({ "vibes.json": vibes, ...extra });
  if (install) {
    mkdirSync(join(root, "node_modules/@demo"), { recursive: true });
    symlinkSync(FIXTURE, join(root, "node_modules/@demo/brand"));
  }
  return root;
}

/** Install a one-file brand package at `node_modules/<name>`. */
function installBrand(root: string, name: string, body: string): void {
  const dir = join(root, "node_modules", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name, type: "module", exports: "./index.js" }),
  );
  writeFileSync(join(dir, "index.js"), `export default ${body};\n`);
}

const brandFindings = (root: string) =>
  checkWorkspaces(root)
    .filter((f) => f.rule === "brand" || f.rule.includes("/"))
    .map((f) => `${f.rule} ${f.path} ${f.key ?? ""}`.trim());

describe("a declared brand", () => {
  it("adds its kind: listed by new --list, created by new, known to check", () => {
    const root = brandRepo(["@demo/brand"]);
    expect(Object.keys(makeableKinds(knownKinds(root)))).toContain("ts-widget");
    expect(Object.keys(makeableKinds(knownKinds()))).not.toContain("ts-widget");
    createWorkspace(root, "ts-widget", "packages/gadget", "A gadget");
    expect(readKind(root, "packages/gadget")).toBe("ts-widget");
    expect(checkWorkspaces(root).filter((f) => f.rule === "kind")).toEqual([]);
  });

  it("runs its rule on its kind, as <brand>/<rule> in the brand layer, until it passes", () => {
    const root = brandRepo(["@demo/brand"]);
    createWorkspace(root, "ts-widget", "packages/gadget", "A gadget");
    const found = checkWorkspaces(root).filter((f) => f.rule === "demo/widget-doc");
    expect(found.map((f) => [f.path, f.severity, f.message])).toEqual([
      ["packages/gadget", "error", "no WIDGET.md"],
    ]);
    expect(layerOf("demo/widget-doc")).toBe("brand");
    writeFileSync(join(root, "packages/gadget/WIDGET.md"), "");
    expect(brandFindings(root)).toEqual([]);
  });

  it("lets an off entry turn its rule off", () => {
    const off = {
      rule: "demo/widget-doc",
      paths: ["packages/gadget"],
      reason: "demo",
      ticket: "t",
    };
    const root = brandRepo(["@demo/brand"], true, {
      "pkg-doctor.json": JSON.stringify({ off: [off] }),
    });
    createWorkspace(root, "ts-widget", "packages/gadget", "A gadget");
    const loose = looseCheck(root);
    expect(loose.off.map((f) => f.rule)).toEqual(["demo/widget-doc"]);
    expect(loose.shown.filter((f) => f.rule === "demo/widget-doc" || f.rule === "config")).toEqual(
      [],
    );
  });

  it("is an error when it is not installed, and the unknown kind's warning names it", () => {
    const root = brandRepo(["@demo/brand"], false, {
      "packages/w/package.json": JSON.stringify({ name: "w", vibes: { kind: "ts-widget" } }),
    });
    const found = checkWorkspaces(root);
    const missing = found.find((f) => f.rule === "brand");
    expect(missing).toMatchObject({ severity: "error", path: ".", key: "missing @demo/brand" });
    expect(missing?.message).toContain("not installed");
    const unknown = found.find((f) => f.rule === "kind" && f.path === "packages/w");
    expect(unknown?.message).toContain("brands vibes.json declares (@demo/brand)");
  });

  it("is refused when it is built for a newer brand API, and so is a non-brand", () => {
    const root = brandRepo(["@demo/next", "@demo/plain"], false);
    installBrand(root, "@demo/next", '{ brandApi: 2, name: "next" }');
    installBrand(root, "@demo/plain", '{ name: "plain" }');
    expect(brandFindings(root)).toEqual(["brand . api @demo/next", "brand . invalid @demo/plain"]);
    const api = checkWorkspaces(root).find((f) => f.key === "api @demo/next");
    expect(api?.message).toContain("built for brand API 2; these tools speak 1");
  });

  it("leaves out a kind it declares badly, with an error", () => {
    const root = brandRepo(["@demo/odd"], false);
    installBrand(
      root,
      "@demo/odd",
      '{ brandApi: 1, name: "odd", kinds: { "x": { manifest: "deno.json", describe: "x" } } }',
    );
    expect(brandFindings(root)).toEqual(["brand . kind odd/x"]);
    expect(knownKinds(root)).not.toHaveProperty("x");
  });
});
