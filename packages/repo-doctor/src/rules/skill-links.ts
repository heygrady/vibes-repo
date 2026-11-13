import { existsSync, lstatSync, readdirSync, readlinkSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { Finding } from "../finding.ts";
import { SKILLS_DIR, STANDARD_SKILLS } from "../skills/link.ts";

const FIX = `\`yarn add -D ${STANDARD_SKILLS}\` (once), then \`yarn pkg-doctor skills\``;

/**
 * `skill-link`, a warning that never fails: one per `.agents/skills/<name>` symlink that is an
 * absolute path (it names one machine's home folder and dangles on every other: a fresh clone, CI,
 * another user) or that dangles (the target is missing: the package is not installed yet, or the
 * skill is gone). Each says the fix. Real folders (a repo's own skills) are not looked at.
 */
export function checkSkillLinks(root: string): Finding[] {
  const dir = join(root, SKILLS_DIR);
  if (!existsSync(dir)) return [];
  const findings: Finding[] = [];
  for (const entry of readdirSync(dir).toSorted()) {
    const path = join(dir, entry);
    if (!lstatSync(path).isSymbolicLink()) continue;
    const target = readlinkSync(path);
    const where = `${SKILLS_DIR}/${entry}`;
    if (isAbsolute(target) && !/\/vibes-repo\/skills\//.test(target))
      findings.push({
        rule: "skill-link",
        severity: "warning",
        path: ".",
        key: `absolute ${entry}`,
        fixable: false,
        message: `${where} is an absolute link (${target}): it dangles on any other machine and in CI. It points outside vibes-repo's skills package, so \`pkg-doctor skills\` cannot move it: the owning repo has to publish its skills as a package first (repo-create skill, references/adopting.md, Other repos' skills).`,
      });
    else if (isAbsolute(target))
      findings.push({
        rule: "skill-link",
        severity: "warning",
        path: ".",
        key: `absolute ${entry}`,
        fixable: false,
        message: `${where} is an absolute link (${target}): it dangles on any other machine and in CI. Fix: ${FIX} (it rewrites it as a relative link into the package; to edit skills live, \`yarn repo-doctor link <checkout>/skills\`, toolchain skill, sharing.md).`,
      });
    else if (!existsSync(path))
      findings.push({
        rule: "skill-link",
        severity: "warning",
        path: ".",
        key: `dangling ${entry}`,
        fixable: false,
        message: `${where} -> ${target} points at nothing. Fix: \`yarn\` if the package is not installed yet, else ${FIX}.`,
      });
  }
  return findings;
}
