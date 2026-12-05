import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tagName } from "./history.ts";
import type { Versioned } from "./ecosystems/types.ts";

/** The `## <version> (<date>)` section of a CHANGELOG (`changelogSection`'s output), if it has one. */
export function releaseNotes(changelog: string, version: string): string | undefined {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`## ${version} `) || l === `## ${version}`);
  if (start < 0) return undefined;
  const next = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  const body = lines.slice(start, next < 0 ? undefined : next).join("\n");
  return `${body.trimEnd()}\n`;
}

/** The notes for a package's current version, from its own CHANGELOG.md (TS and Python alike). */
export function packageNotes(root: string, pkg: Versioned): string | undefined {
  const path = join(root, pkg.dir, "CHANGELOG.md");
  return existsSync(path) ? releaseNotes(readFileSync(path, "utf8"), pkg.version) : undefined;
}

/** What the release step makes: the tag and the notes (none: GitHub writes its own). */
export interface ReleaseJob {
  readonly tag: string;
  readonly notes: string | undefined;
}

export function releaseJob(root: string, pkg: Versioned): ReleaseJob {
  return { tag: tagName(pkg), notes: packageNotes(root, pkg) };
}
