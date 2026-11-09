import { fixRepoGate } from "../age-gate/index.ts";
import { readText } from "../workspaces.ts";
import { githubScopes, manifests } from "./find.ts";
import { addScope } from "./ts.ts";

/** The scope whose packages this standard publishes to GitHub Packages. */
export const OWN_SCOPE = "heygrady";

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

/**
 * What `.yarnrc.yml` lacks for a repo that installs an `@heygrady` package from GitHub Packages:
 * the scope's route there (`npmScopes.heygrady`). Empty when it is there, or when the repo takes
 * no `@heygrady` package from the registry. The `yarn-github-scope` rule reports it; the scope's
 * exemption from the age gate is the `age-gate` rule's, for every routed scope.
 */
export function yarnrcMissing(root: string): string[] {
  if (!pinsOwnScope(root)) return [];
  return githubScopes(root).includes(OWN_SCOPE) ? [] : [`npmScopes.${OWN_SCOPE} (GitHub Packages)`];
}

/**
 * Write what `yarnrcMissing` asks for into `.yarnrc.yml`, then exempt every routed scope from the
 * age gate (the `age-gate` rule's `exempt` fix), so a first pin is not refused as quarantined.
 * Returns one line per change.
 */
export function fixYarnrc(root: string): string[] {
  const lines = yarnrcMissing(root).length > 0 ? [addScope(root, OWN_SCOPE)] : [];
  return [...lines, ...fixRepoGate(root, ["exempt"])];
}
