/**
 * A locked package that has prebuilt wheels for other Pythons and none for the repo's: every fresh
 * install compiles it from source, silently. DuckDB on a new Python took 22 minutes of each CI run
 * and gigabytes of build files. Read from `uv.lock` alone, so it costs nothing and needs no network.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";

const PLATFORMS = {
  "this kind of Mac": (tag: string) => /^macosx_.*_(arm64|universal2)$/.test(tag),
  "Linux (CI and job hosts)": (tag: string) => /linux.*_x86_64$/.test(tag),
} as const;

interface Wheel {
  readonly pythons: readonly string[];
  readonly abis: readonly string[];
  readonly platforms: readonly string[];
}

/** `name-1.0-cp313-cp313-macosx_11_0_arm64.whl`: its last three parts, each a dotted list. */
function readWheel(url: string): Wheel | undefined {
  const parts = decodeURIComponent(url.split("/").at(-1) ?? "")
    .replace(/\.whl$/, "")
    .split("-");
  if (parts.length < 5) return undefined;
  const [pythons, abis, platforms] = parts.slice(-3).map((p) => p.split("."));
  return { pythons: pythons!, abis: abis!, platforms: platforms! };
}

/** Whether CPython 3.`minor` can install it, the platform aside. */
function runsOn(wheel: Wheel, minor: number): boolean {
  const own = `cp3${minor}`;
  return wheel.pythons.some((python) => {
    if (wheel.abis.includes("none")) return /^py3\d*$/.test(python) || python === own;
    if (wheel.abis.includes("abi3")) return Number(/^cp3(\d+)$/.exec(python)?.[1] ?? 99) <= minor;
    return python === own && wheel.abis.includes(own);
  });
}

/** `3.10-3.13` for the CPython versions the wheels name, for the message. */
function versions(wheels: readonly Wheel[]): string {
  const minors = wheels
    .flatMap((w) => w.pythons.map((p) => Number(/^cp3(\d+)$/.exec(p)?.[1] ?? 0)))
    .filter((n) => n > 0);
  const [low, high] = [Math.min(...minors), Math.max(...minors)];
  return low === high ? `3.${low}` : `3.${low} to 3.${high}`;
}

/** Warn for each package a fresh install would compile because the repo's Python is one it has no
 * wheel for. Silent for one with no wheels for a platform at all (pure Python, or not for it). */
export function checkWheels(root: string): Finding[] {
  const [pin, lock] = [".python-version", "uv.lock"].map((f) => join(root, f));
  if (!existsSync(pin!) || !existsSync(lock!)) return [];
  const minor = Number(/^3\.(\d+)/.exec(readFileSync(pin!, "utf8").trim())?.[1]);
  if (!minor) return [];
  const found: Finding[] = [];
  for (const block of readFileSync(lock!, "utf8").split("[[package]]\n").slice(1)) {
    const name = /^name = "([^"]+)"/m.exec(block)?.[1];
    const version = /^version = "([^"]+)"/m.exec(block)?.[1];
    if (!name || !/^source = \{ registry/m.test(block) || !/^sdist = /m.test(block)) continue;
    const wheels = [...block.matchAll(/url = "([^"]+\.whl)"/g)]
      .map((m) => readWheel(m[1]!))
      .filter((w) => w !== undefined);
    if (wheels.some((w) => w.platforms.includes("any") && runsOn(w, minor))) continue;
    for (const [platform, fits] of Object.entries(PLATFORMS)) {
      const built = wheels.filter((w) => w.platforms.some(fits));
      if (built.length === 0 || built.some((w) => runsOn(w, minor))) continue;
      found.push({
        rule: "python-source-build",
        severity: "warning",
        path: ".",
        key: `${name} ${platform}`,
        fixable: false,
        message:
          `${name} ${version} has prebuilt files for Python ${versions(built)} and none for 3.${minor} on ${platform}: ` +
          `each fresh install compiles it, which can take many minutes and gigabytes. ` +
          `Use a ${name} release that has them (uv lock --upgrade-package ${name}), or pin .python-version to one it supports.`,
      });
    }
  }
  return found;
}
