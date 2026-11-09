import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { git } from "./git.ts";

/**
 * Links to another repo's checkout that `main` must not hold (a TS `portal:` or `link:` in the
 * root `resolutions`, a uv `path` source that leaves the repo). Each entry names the file and
 * the link. A PR branch with any is not ready: `repo-doctor pin` them first (cross-repo skill).
 */
export function linksToOtherRepos(root: string): string[] {
  const found: string[] = [];
  const outside = (from: string, target: string) => {
    const abs = isAbsolute(target) ? target : resolve(from, target);
    return relative(root, abs).startsWith("..");
  };
  const manifest = join(root, "package.json");
  if (existsSync(manifest)) {
    const resolutions = (
      JSON.parse(readFileSync(manifest, "utf8")) as {
        resolutions?: Record<string, string>;
      }
    ).resolutions;
    for (const [name, spec] of Object.entries(resolutions ?? {})) {
      const m = /^(?:portal|link):(.+)$/.exec(spec);
      if (m?.[1] && outside(root, m[1])) found.push(`package.json: ${name} -> ${spec}`);
    }
  }
  const files = git(root, ["ls-files", "*pyproject.toml"]).split("\n").filter(Boolean);
  for (const file of files) {
    const text = readFileSync(join(root, file), "utf8");
    for (const m of text.matchAll(/^(\S+)\s*=\s*\{[^}]*\bpath\s*=\s*"([^"]+)"/gm)) {
      if (m[2] && outside(dirname(join(root, file)), m[2]))
        found.push(`${file}: ${m[1]} -> ${m[2]}`);
    }
  }
  return found;
}
