import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import { githubScopes } from "../links/find.ts";
import { addScope } from "../links/ts.ts";
import { manifests } from "../links/find.ts";
import { readText } from "@heygrady/repo-doctor";

/** The scope whose packages this standard publishes to GitHub Packages and installs fresh. */
export const OWN_SCOPE = "heygrady";
const GLOB = `@${OWN_SCOPE}/*`;
const PREAPPROVED = /^npmPreapprovedPackages:[ \t]*(.*)$/m;

/** True when a package.json in the repo takes an `@heygrady` package from the registry (not workspace or portal). */
function pinsOwnScope(root: string): boolean {
  return manifests(root).node.some((path) => {
    const text = readText(root, path);
    if (!text) return false;
    const pkg = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
    return ["dependencies", "devDependencies", "optionalDependencies"].some((key) =>
      Object.entries(pkg[key] ?? {}).some(
        ([name, spec]) =>
          name.startsWith(`@${OWN_SCOPE}/`) &&
          typeof spec === "string" &&
          !/^(?:workspace|portal|link|file):/.test(spec),
      ),
    );
  });
}

/** True when `.yarnrc.yml` lists the `@heygrady/*` glob under `npmPreapprovedPackages`. */
export function preapproved(yml: string): boolean {
  const inline = PREAPPROVED.exec(yml)?.[1] ?? "";
  if (inline.includes(GLOB)) return true;
  // The block list runs over indented items, comment lines and blank lines; only items count.
  const block =
    /^npmPreapprovedPackages:[ \t]*\n((?:[ \t]+-.*\n?|[ \t]*#.*\n?|[ \t]*\n)*)/m.exec(yml)?.[1] ??
    "";
  return block.split("\n").some((line) => /^[ \t]+-/.test(line) && line.includes(GLOB));
}

/**
 * `yarn-github-scope`, an error: a repo that installs an `@heygrady` package from GitHub Packages
 * needs `.yarnrc.yml` to route the scope there (`npmScopes.heygrady`) and to preapprove it
 * (`npmPreapprovedPackages: ["@heygrady/*"]`). Without the preapproval Yarn's age gate refuses
 * a freshly published version as "quarantined". Fixable; `pkg-doctor fix` writes both.
 */
export function checkYarnrc(root: string): Finding[] {
  if (!pinsOwnScope(root)) return [];
  const missing: string[] = [];
  if (!githubScopes(root).includes(OWN_SCOPE))
    missing.push(`npmScopes.${OWN_SCOPE} (GitHub Packages)`);
  if (!preapproved(readText(root, ".yarnrc.yml")))
    missing.push(`npmPreapprovedPackages: ["${GLOB}"]`);
  if (missing.length === 0) return [];
  return [
    {
      rule: "yarn-github-scope",
      severity: "error",
      path: ".",
      key: "yarnrc",
      fixable: true,
      message: `.yarnrc.yml is missing ${missing.join(" and ")}: the repo installs @${OWN_SCOPE} packages from GitHub Packages, and Yarn's age gate refuses a fresh version as "quarantined" without them.`,
    },
  ];
}

/** Write what `checkYarnrc` asks for into `.yarnrc.yml`; returns one line per change. */
export function fixYarnrc(root: string): string[] {
  const lines: string[] = [];
  if (!githubScopes(root).includes(OWN_SCOPE)) lines.push(addScope(root, OWN_SCOPE));
  const yml = readText(root, ".yarnrc.yml");
  if (!preapproved(yml)) {
    const inline = PREAPPROVED.exec(yml)?.[1]?.trim() ?? "";
    let next: string;
    if (inline === "") {
      if (/^npmPreapprovedPackages:/m.test(yml))
        next = yml.replace(/^npmPreapprovedPackages:[ \t]*\n/m, (m) => `${m}  - "${GLOB}"\n`);
      else
        next = `${yml.trimEnd()}${yml.trim() ? "\n\n" : ""}npmPreapprovedPackages: ["${GLOB}"]\n`;
    } else if (inline.startsWith("[") && inline.endsWith("]")) {
      const items = inline.slice(1, -1).trim();
      next = yml.replace(
        PREAPPROVED,
        `npmPreapprovedPackages: [${items ? `${items}, ` : ""}"${GLOB}"]`,
      );
    } else
      throw new Error(
        `.yarnrc.yml: cannot add ${GLOB} to npmPreapprovedPackages (${inline}): add it by hand`,
      );
    writeFileSync(join(root, ".yarnrc.yml"), next);
    lines.push(`.yarnrc.yml: npmPreapprovedPackages ${GLOB}`);
  }
  return lines;
}
