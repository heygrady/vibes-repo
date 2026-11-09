import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readText } from "../workspaces.ts";
import { githubScopes, manifests } from "./find.ts";
import { addScope } from "./ts.ts";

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
 * What `.yarnrc.yml` lacks for a repo that installs an `@heygrady` package from GitHub Packages:
 * the scope's route there (`npmScopes.heygrady`) and its preapproval (Yarn's age gate refuses a
 * fresh version as "quarantined" without it). Empty when nothing is missing, or when the repo
 * takes no `@heygrady` package from the registry. pkg-doctor's `yarn-github-scope` rule reports it.
 */
export function yarnrcMissing(root: string): string[] {
  if (!pinsOwnScope(root)) return [];
  const missing: string[] = [];
  if (!githubScopes(root).includes(OWN_SCOPE))
    missing.push(`npmScopes.${OWN_SCOPE} (GitHub Packages)`);
  if (!preapproved(readText(root, ".yarnrc.yml")))
    missing.push(`npmPreapprovedPackages: ["${GLOB}"]`);
  return missing;
}

/** `yml` with `glob` added to `npmPreapprovedPackages` (inline or block list), or the key added. */
export function withPreapproval(yml: string, glob: string = GLOB): string {
  const inline = PREAPPROVED.exec(yml)?.[1]?.trim() ?? "";
  if (inline === "") {
    if (/^npmPreapprovedPackages:/m.test(yml))
      return yml.replace(/^npmPreapprovedPackages:[ \t]*\n/m, (m) => `${m}  - "${glob}"\n`);
    return `${yml.trimEnd()}${yml.trim() ? "\n\n" : ""}npmPreapprovedPackages: ["${glob}"]\n`;
  }
  if (inline.startsWith("[") && inline.endsWith("]")) {
    const items = inline.slice(1, -1).trim();
    return yml.replace(
      PREAPPROVED,
      `npmPreapprovedPackages: [${items ? `${items}, ` : ""}"${glob}"]`,
    );
  }
  throw new Error(
    `.yarnrc.yml: cannot add ${glob} to npmPreapprovedPackages (${inline}): add it by hand`,
  );
}

/** Write what `yarnrcMissing` asks for into `.yarnrc.yml`; returns one line per change. */
export function fixYarnrc(root: string): string[] {
  const lines: string[] = [];
  if (!githubScopes(root).includes(OWN_SCOPE)) lines.push(addScope(root, OWN_SCOPE));
  const yml = readText(root, ".yarnrc.yml");
  if (!preapproved(yml)) {
    writeFileSync(join(root, ".yarnrc.yml"), withPreapproval(yml));
    lines.push(`.yarnrc.yml: npmPreapprovedPackages ${GLOB}`);
  }
  return lines;
}
