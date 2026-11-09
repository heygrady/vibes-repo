import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  globOf,
  npmRoutedScopes,
  preapprovedGlobs,
  routedScopes,
  withPreapproval,
} from "../age-gate/index.ts";
import { addIniList, getIni, getIniList, setIni } from "./npmrc.ts";
import { NPMRC, REGISTRY, tokenSource, YARNRC } from "./policy.ts";
import { getYaml, setYaml } from "./yaml.ts";

/** Where each setting lives in `~/.yarnrc.yml` and `~/.npmrc`. */
const HOST = REGISTRY.server.replace(/^https?:/, "");
export const YARN = {
  route: ["npmScopes", REGISTRY.scope, "npmRegistryServer"],
  token: ["npmRegistries", `${REGISTRY.server}/`, "npmAuthToken"],
  gate: ["npmMinimalAgeGate"],
} as const;
export const NPM = {
  route: `@${REGISTRY.scope}:registry`,
  token: `${HOST}/:_authToken`,
  gate: "min-release-age",
  exempt: "min-release-age-exclude",
} as const;

export interface FilePlan {
  readonly file: string;
  readonly before: string;
  readonly after: string;
  /** One line per setting changed: names and values, never a secret. */
  readonly changes: string[];
  /** Settings left as they are, and why (a literal token waits for the keychain move). */
  readonly kept: string[];
}

const read = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");
const LITERAL_KEPT =
  "holds a literal token: kept; move it to the keychain first (gh-repo skill, references/local-secrets.md), then run this again";

/** What `~/.yarnrc.yml` needs to match the policy. */
export function planYarnrc(home: string): FilePlan {
  const before = read(join(home, YARNRC));
  let after = before;
  const changes: string[] = [];
  const kept: string[] = [];
  const set = (path: readonly string[], value: string, shown: string): void => {
    const now = getYaml(after, path);
    if (now === value.replace(/^"(.*)"$/, "$1")) return;
    after = setYaml(after, path, value);
    changes.push(`${path.join(".")}: ${shown}`);
  };
  set(YARN.route, `"${REGISTRY.server}"`, REGISTRY.server);
  const token = tokenSource(getYaml(after, YARN.token));
  if (token === "literal") kept.push(`${YARN.token.join(".")} ${LITERAL_KEPT}`);
  else set(YARN.token, `"\${${REGISTRY.tokenEnv}:-}"`, `\${${REGISTRY.tokenEnv}:-}`);
  set(YARN.gate, `"${REGISTRY.ageDays}d"`, `${REGISTRY.ageDays}d`);
  for (const glob of routedScopes(after).map(globOf)) {
    if (preapprovedGlobs(after).includes(glob)) continue;
    after = withPreapproval(after, glob);
    changes.push(`npmPreapprovedPackages: ${glob}`);
  }
  return { file: `~/${YARNRC}`, before, after, changes, kept };
}

/** What `~/.npmrc` needs to match the policy. */
export function planNpmrc(home: string): FilePlan {
  const before = read(join(home, NPMRC));
  let after = before;
  const changes: string[] = [];
  const kept: string[] = [];
  const set = (key: string, value: string): void => {
    if (getIni(after, key) === value) return;
    after = setIni(after, key, value);
    changes.push(`${key}=${value}`);
  };
  set(NPM.route, REGISTRY.server);
  if (tokenSource(getIni(after, NPM.token)) === "literal")
    kept.push(`${NPM.token} ${LITERAL_KEPT}`);
  else set(NPM.token, `\${${REGISTRY.tokenEnv}}`);
  set(NPM.gate, String(REGISTRY.ageDays));
  for (const glob of npmRoutedScopes(after).map(globOf)) {
    if (getIniList(after, NPM.exempt).includes(glob)) continue;
    after = addIniList(after, NPM.exempt, glob);
    changes.push(`${NPM.exempt}[]=${glob}`);
  }
  return { file: `~/${NPMRC}`, before, after, changes, kept };
}

export interface RegistryOutcome {
  /** Lines for stdout: settings and file names, never a secret. */
  readonly lines: string[];
  /** Files written (with `apply`) or that would be. */
  readonly changed: number;
}

/**
 * `repo-doctor registry`: both files from the one policy. Dry run (the default) lists what would
 * change; `apply` writes it, a new file `600`, an existing one keeping its mode. Idempotent: a
 * second run changes nothing. A literal token is never overwritten or printed.
 */
export function runRegistry(home: string, apply: boolean): RegistryOutcome {
  const plans = [planYarnrc(home), planNpmrc(home)];
  const lines = [`machine registry config: ${apply ? "apply" : "dry run"} (${home})`];
  let changed = 0;
  for (const plan of plans) {
    if (plan.changes.length > 0) changed++;
    lines.push(
      plan.changes.length === 0
        ? `  ${plan.file}: as the policy says`
        : `  ${plan.file}: ${apply ? "set" : "would set"} ${plan.changes.length}`,
      ...plan.changes.map((c) => `    ${c}`),
      ...plan.kept.map((k) => `    ${k}`),
    );
    if (apply && plan.after !== plan.before) {
      const path = join(home, plan.file.slice(2));
      writeFileSync(path, plan.after, existsSync(path) ? {} : { mode: 0o600 });
    }
  }
  if (!apply && changed > 0) lines.push("  run again with --apply to write them");
  return { lines, changed };
}
