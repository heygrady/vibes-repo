import { existsSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { readText } from "../workspaces.ts";
import { stringValue } from "../toml.ts";
import { unregisterPython } from "../register.ts";

interface RootPackage {
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

interface Workspace {
  dir: string;
  name: string;
  python: boolean;
  scripts: Record<string, string>;
}

function readWorkspace(root: string, dir: string): Workspace {
  if (existsSync(join(root, dir, "package.json"))) {
    const pkg = JSON.parse(readText(root, `${dir}/package.json`)) as RootPackage & { name: string };
    return { dir, name: pkg.name, python: false, scripts: pkg.scripts ?? {} };
  }
  const name = stringValue(readText(root, `${dir}/pyproject.toml`), "project", "name");
  return { dir, name: name ?? basename(dir), python: true, scripts: {} };
}

/** Rewrite one file's text, if it exists. */
export function edit(root: string, path: string, change: (text: string) => string): void {
  if (!existsSync(join(root, path))) return;
  const text = readText(root, path);
  const next = change(text);
  if (next !== text) writeFileSync(join(root, path), next);
}

/** The root scripts that only made sense with the dropped workspaces, tidied to what is left. */
function tidyScripts(pkg: RootPackage, dropped: Workspace[], kept: Workspace[]): void {
  const scripts = { ...pkg.scripts };
  const names = dropped.map((w) => w.name);
  for (const [k, v] of Object.entries(scripts))
    if (names.some((n) => new RegExp(`(^|[\\s"'])${n}(?![\\w-])`).test(v))) delete scripts[k];
  const node = kept.filter((w) => !w.python);
  const any = (script: string) => node.some((w) => script in w.scripts);
  if (!any("dev")) delete scripts["dev:ts"];
  if (!any("build")) delete scripts.build;
  // A root fan-out with no declaring workspace recurses (Yarn's colon-script fallback).
  if (!any("test:e2e")) delete scripts["test:e2e"];
  if (!any("check")) {
    delete scripts["check:workspaces"];
    if (scripts.check) scripts.check = scripts.check.replace(" && yarn check:workspaces", "");
  }
  const devs = ["dev:ts", "dev:py"].filter((s) => s in scripts);
  if (scripts.dev?.startsWith("concurrently") && devs.length < 2) {
    if (devs[0]) scripts.dev = `yarn ${devs[0]}`;
    else delete scripts.dev;
  }
  if (!Object.values(scripts).some((v) => v.includes("concurrently")) && pkg.devDependencies)
    delete pkg.devDependencies.concurrently;
  if (node.length === 0 && scripts["test:ts"]) scripts["test:ts"] += " --passWithNoTests";
  if (!kept.some((w) => w.python) && scripts["test:py"])
    scripts["test:py"] = `${scripts["test:py"]} || test $? -eq 5`;
  pkg.scripts = scripts;
}

/** Lines of a markdown table whose first cell is one of `cells` (backticked), removed. */
function dropRows(text: string, cells: readonly string[]): string {
  if (cells.length === 0) return text;
  const escaped = cells.map((c) => c.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text.replaceAll(new RegExp(`^\\| \`(${escaped.join("|")})\` .*\\n`, "gm"), "");
}

/** Words about a root script that outlive its name: the template's command table says "the app's check". */
const ABOUT_SCRIPTS: Readonly<Record<string, RegExp>> = {
  "check:workspaces": /,? the app's check/g,
};

/**
 * Prose that names a removed root script: the bullet that mentions it, or the clause in a
 * sentence, so AGENTS.md never points at a `yarn` command the new repo does not have.
 */
function dropMentions(text: string, scripts: readonly string[]): string {
  // A bold-led paragraph about a removed script is about what it ran: it goes whole
  // ("**The operator owns the dev servers.** ... `yarn dev` ..." once no app has a dev server).
  let out = text
    .split("\n\n")
    .filter((p) => !(p.startsWith("**") && scripts.some((s) => p.includes(`\`yarn ${s}\``))))
    .join("\n\n");
  for (const [script, phrase] of Object.entries(ABOUT_SCRIPTS))
    if (scripts.includes(script)) out = out.replaceAll(phrase, "");
  for (const s of scripts) {
    const cmd = `\`yarn ${s}\``.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const line = String.raw`(?:(?!\n- |\n\n)[^])*`;
    out = out
      .replaceAll(new RegExp(`^- ${line}?${cmd}${line}\\n`, "gm"), "")
      .replaceAll(new RegExp(`,? or ${cmd}[^.]*(?=\\.)`, "g"), "")
      .replaceAll(new RegExp(`, ${cmd}`, "g"), "")
      .replaceAll(new RegExp(`${cmd}, or one\\s+app's,`, "g"), "any dev server,");
  }
  return out;
}

/**
 * Delete the dropped example workspaces and everything the root holds for them: uv members,
 * root dependencies and sources, the root devDependency of a CLI, the scripts that ran them, and
 * their rows in the AGENTS.md ownership map and commands table and in the README's tree.
 * Returns the root scripts it removed.
 */
export function dropWorkspaces(root: string, droppedDirs: string[], keptDirs: string[]): string[] {
  const dropped = droppedDirs.map((d) => readWorkspace(root, d));
  const kept = keptDirs.map((d) => readWorkspace(root, d));
  for (const w of dropped) {
    rmSync(join(root, w.dir), { recursive: true, force: true });
    if (w.python) unregisterPython(root, w.dir, w.name);
  }
  // With every Python example gone (`--keep none`, `--keep ts`), an emptied array reads `[]`.
  edit(root, "pyproject.toml", (t) => t.replaceAll(/= \[\s*\]/g, "= []"));
  const pkg = JSON.parse(readText(root, "package.json")) as RootPackage;
  const before = Object.keys(pkg.scripts ?? {});
  for (const w of dropped) delete pkg.devDependencies?.[w.name];
  tidyScripts(pkg, dropped, kept);
  writeFileSync(join(root, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
  const removed = before.filter((s) => !(s in (pkg.scripts ?? {})));
  edit(root, "AGENTS.md", (t) =>
    dropMentions(
      dropRows(
        dropRows(t, droppedDirs),
        removed.map((s) => `yarn ${s}`),
      ),
      removed,
    ),
  );
  const leaves = droppedDirs.map((d) => basename(d)).join("|");
  if (leaves)
    edit(root, "README.md", (t) =>
      t
        .replaceAll(new RegExp(`^ +(${leaves})/ .*\\n`, "gm"), "")
        .replaceAll(/^(apps|packages|tools)\/\n(?! )/gm, ""),
    );
  return removed;
}

/** A Python dev dependency only a dropped example used, and any pytest warning filter for it. */
export function dropPythonDev(root: string, dist: string): void {
  edit(root, "pyproject.toml", (t) =>
    t
      .replace(new RegExp(`,\\s*"${dist}[^"]*"|"${dist}[^"]*",?\\s*`), "")
      .replaceAll(new RegExp(`^#.*${dist}.*\\n|^filterwarnings = .*${dist}.*\\n`, "gim"), ""),
  );
}

/** A `.yarnrc.yml` package extension only a dropped example needed; the block goes when empty. */
export function dropYarnExtension(root: string, pkg: string): void {
  const entry = new RegExp(`^  "${pkg.replaceAll("/", "\\/")}@[^"]*":\\n(    .*\\n)*`, "m");
  edit(root, ".yarnrc.yml", (t) =>
    t.replace(entry, "").replace(/^packageExtensions:\n(?! )\n?/m, ""),
  );
}
