import { existsSync } from "node:fs";
import { join } from "node:path";
import { readText, type WorkspaceDir } from "@heygrady/repo-doctor";
import type { Finding } from "../finding.ts";
import { readCatalog, skillFolders } from "../skills/catalog.ts";

/**
 * A skills package (`"vibes": { "kind": "skills" }`): content, not code, so none of the TS
 * rules apply (no src/, tests/, docs/, ESM or build). It needs a name and a README.md, which is
 * its catalog; `skills-catalog` warns a skill folder the catalog does not list, a row with no
 * folder, and a folder with no `SKILL.md`.
 */
export function checkSkills(root: string, w: WorkspaceDir): Finding[] {
  const out: Finding[] = [];
  const pkg = JSON.parse(readText(root, `${w.dir}/package.json`) || "{}") as { name?: string };
  const at = (rule: Finding["rule"], message: string, key?: string): void => {
    out.push({ rule, severity: "warning", path: w.dir, message, fixable: false, key });
  };
  if (!pkg.name)
    out.push({
      rule: "node-name",
      severity: "error",
      path: w.dir,
      message: "package.json has no name.",
      fixable: false,
    });
  const dir = join(root, w.dir);
  if (!existsSync(join(dir, "README.md"))) {
    at("readme", "no README.md: a skills package's README is its catalog (skill, tier, what for).");
    return out;
  }
  const listed = new Set(readCatalog(dir).map((e) => e.name));
  const folders = skillFolders(dir);
  for (const f of folders)
    if (!existsSync(join(dir, f, "SKILL.md")))
      at("skills-catalog", `${f}/ has no SKILL.md.`, `no-skill-md ${f}`);
  for (const f of folders)
    if (!listed.has(f) && existsSync(join(dir, f, "SKILL.md")))
      at(
        "skills-catalog",
        `${f} is not in README.md's catalog: add a row with its tier (core or optional).`,
        `unlisted ${f}`,
      );
  for (const name of listed)
    if (!folders.includes(name))
      at(
        "skills-catalog",
        `README.md lists ${name}, but there is no ${name}/ folder.`,
        `no-folder ${name}`,
      );
  return out;
}
