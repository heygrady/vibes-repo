import type { Finding } from "../finding.ts";
import type { WorkspaceDir } from "@heygrady/repo-doctor";

/**
 * Every workspace folder is TS or Python: package.json (with or without a deno.json beside it),
 * deno.json alone (a Deno member), or pyproject.toml.
 */
export function checkManifests(dirs: readonly WorkspaceDir[]): Finding[] {
  return dirs.flatMap((w): Finding[] => {
    if (!w.hasPackageJson && !w.hasPyproject && !w.hasDenoJson)
      return [
        {
          rule: "manifest",
          severity: "error",
          path: w.dir,
          message:
            "no package.json, pyproject.toml or deno.json: tools see a folder, not a workspace. Add one; a folder of Python scripts can start as a virtual uv member ([tool.uv] package = false; package-doctor skill, migrations).",
          fixable: false,
        },
      ];
    if (w.hasPyproject && (w.hasPackageJson || w.hasDenoJson))
      return [
        {
          rule: "manifest",
          severity: "error",
          path: w.dir,
          message: `both ${w.hasPackageJson ? "package.json" : "deno.json"} and pyproject.toml: a workspace is TS or Python, not both.`,
          fixable: false,
        },
      ];
    return [];
  });
}

/**
 * `folder-name` (error, no fix): workspace folder names are unique across apps/, packages/ and
 * tools/, because the folder is the package's identity in the repo: its tag
 * (`<folder>@<version>`), its changeset (`.changeset/<folder>.md`) and its commit scope. Two
 * folders with one name collide at the first version step. Renaming is a repo job.
 */
export function checkFolderNames(dirs: readonly WorkspaceDir[]): Finding[] {
  const byName = new Map<string, string[]>();
  for (const w of dirs) {
    const name = w.dir.split("/").at(-1)!;
    byName.set(name, [...(byName.get(name) ?? []), w.dir]);
  }
  return dirs.flatMap((w): Finding[] => {
    const name = w.dir.split("/").at(-1)!;
    const others = byName.get(name)!.filter((d) => d !== w.dir);
    if (others.length === 0) return [];
    return [
      {
        rule: "folder-name",
        severity: "error",
        path: w.dir,
        message: `the folder name ${name} is also ${others.join(", ")}: the folder is the package's identity (its tag ${name}@<version>, its changeset, its commit scope), so the versions collide. Rename all but one (a repo job).`,
        fixable: false,
      },
    ];
  });
}
