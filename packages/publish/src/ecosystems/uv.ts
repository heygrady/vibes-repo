import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalize, pyDeclared } from "@heygrady/repo-doctor";
import type { Ecosystem, Versioned } from "./types.ts";

const VERSION = /^(version\s*=\s*")([^"]*)(")/m;
const HEADER = /^\[project\][ \t]*$/m;

/** The `[project]` table's body. */
function projectTable(toml: string): string {
  const header = HEADER.exec(toml);
  if (!header) return "";
  const rest = toml.slice(header.index + header[0].length);
  const next = /^\[/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

function uvLock(root: string): boolean {
  for (const args of [["lock", "--offline"], ["lock"]]) {
    if (spawnSync("uv", args, { cwd: root, stdio: "ignore" }).status === 0) return true;
  }
  return false;
}

function verifyUv(
  root: string,
  pkgs: readonly Versioned[],
  say?: (line: string) => void,
): string[] {
  if (pkgs.length === 0) return [];
  const probe = spawnSync("uv", ["--version"], { cwd: root, stdio: "ignore" });
  if (probe.status !== 0) {
    say?.("verify (python): no-op: uv not installed");
    return [];
  }
  const outDir = mkdtempSync(join(tmpdir(), "vibes-publish-uv-"));
  const failures: string[] = [];
  let built = 0;
  try {
    for (const pkg of pkgs) {
      const text = readFileSync(join(root, pkg.manifest), "utf8");
      if (!/^\[build-system\]/m.test(text)) continue;
      const done = spawnSync("uv", ["build", "--package", pkg.name, "--out-dir", outDir], {
        cwd: root,
        encoding: "utf8",
        timeout: 60_000,
      });
      if (done.status !== 0) {
        const why = done.error
          ? done.error.message
          : `${done.stdout ?? ""}${done.stderr ?? ""}`.trim();
        failures.push(`uv build --package ${pkg.name} failed: ${why}`);
      } else {
        built++;
      }
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
  if (failures.length === 0) {
    say?.(
      built > 0
        ? `verify (python): run (built ${built} wheel/sdist package(s))`
        : "verify (python): no-op: no buildable uv packages",
    );
  }
  return failures;
}

/** The uv workspace: `pyproject.toml`'s `[project]` version, one `uv.lock` at the root. */
export const uv: Ecosystem = {
  kind: "python",
  find(root, dir, folder) {
    const toml = `${dir}/pyproject.toml`;
    if (!existsSync(join(root, toml))) return undefined;
    const project = projectTable(readFileSync(join(root, toml), "utf8"));
    const name = /^name\s*=\s*"([^"]*)"/m.exec(project)?.[1];
    const version = VERSION.exec(project)?.[2];
    // `dynamic = ["version"]` has no version line: its version comes from elsewhere.
    if (!name || !version) return undefined;
    return { dir, folder, name, kind: "python", manifest: toml, version };
  },
  versionIn: (text) => VERSION.exec(projectTable(text))?.[2],
  versionLine: "^version",
  write(root, pkg, version) {
    const path = join(root, pkg.manifest);
    const text = readFileSync(path, "utf8");
    const header = HEADER.exec(text);
    const start = header ? header.index : 0;
    writeFileSync(
      path,
      text.slice(0, start) + text.slice(start).replace(VERSION, `$1${version}$3`),
    );
    return [];
  },
  extraFiles: () => [],
  /**
   * A uv member depends on another member by naming it in its runtime requirements (`[project]`
   * dependencies and extras; dependency groups are dev): a consumer pins such a set at the
   * dependent's tag (repo-doctor `pinSet`), so the dependent needs a new tag to carry the new
   * dependency, the same as a node package.
   */
  dependencies(root, pkg, all) {
    const members = new Map(
      all.filter((p) => p.kind === "python").map((p) => [normalize(p.name), p.name]),
    );
    const text = existsSync(join(root, pkg.manifest))
      ? readFileSync(join(root, pkg.manifest), "utf8")
      : "";
    const deps = [...pyDeclared(text).runtime].flatMap((d) => {
      const name = members.get(d);
      return name && name !== pkg.name ? [name] : [];
    });
    return { name: pkg.name, version: pkg.version, private: false, deps };
  },
  lockfile: { path: "uv.lock", refresh: uvLock, retry: "uv lock" },
  verify: verifyUv,
};
