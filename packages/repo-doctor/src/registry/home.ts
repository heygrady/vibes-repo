import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  gateDays,
  globOf,
  npmRoutedScopes,
  preapprovedGlobs,
  routedScopes,
} from "../age-gate/index.ts";
import { getIni, getIniList } from "./npmrc.ts";
import { NPM, YARN } from "./plan.ts";
import { NPMRC, REGISTRY, tokenSource, YARNRC } from "./policy.ts";
import { getYaml } from "./yaml.ts";

/** Token-bearing keys: Yarn's `npmAuthToken`/`npmAuthIdent`, npm's `_authToken`/`_auth`/`_password`. */
const YARN_SECRET = /^\s*(npmAuthToken|npmAuthIdent)\s*:\s*(.*?)\s*$/;
const NPM_SECRET = /^\s*([^;#=\s][^=]*?(?:_authToken|_auth|_password))\s*=\s*(.*?)\s*$/;

export interface SecretFile {
  readonly file: string;
  /** Where each literal sits (`line 3 npmAuthToken`): a place, never the value. */
  readonly literals: string[];
  /** The file's mode, when others can read it (`644`). */
  readonly worldReadable?: string;
}

/**
 * The machine's rc files that hold a secret itself rather than naming a variable: read-only, and
 * only the key and line are kept. A file is world-readable when others have read permission.
 */
export function literalSecrets(home: string): SecretFile[] {
  const out: SecretFile[] = [];
  for (const [name, pattern] of [
    [YARNRC, YARN_SECRET],
    [NPMRC, NPM_SECRET],
  ] as const) {
    const path = join(home, name);
    if (!existsSync(path)) continue;
    const literals = readFileSync(path, "utf8")
      .split("\n")
      .flatMap((line, i) => {
        const m = pattern.exec(line);
        if (!m || line.trim().startsWith("#")) return [];
        return tokenSource(m[2]) === "literal" ? [`line ${i + 1} ${m[1]}`] : [];
      });
    if (literals.length === 0) continue;
    const mode = statSync(path).mode & 0o777;
    out.push({
      file: `~/${name}`,
      literals,
      ...(mode & 0o004 ? { worldReadable: mode.toString(8) } : {}),
    });
  }
  return out;
}

/** The routed scopes a file leaves out of its gate's exemptions, as `@scope/*`. */
function unexempt(routed: readonly string[], exempt: readonly string[]): string[] {
  return routed.map(globOf).filter((g) => !exempt.includes(g));
}

/**
 * Where `~/.yarnrc.yml` and `~/.npmrc` disagree about our scope's registry, its token's source
 * (the variable it names, or `literal`) and the age gate, and each scope a file routes to its own
 * registry but does not exempt from its gate (ours is what we route). One line per setting, never
 * a value of a token.
 */
export function registryDrift(home: string): string[] {
  const read = (name: string): string =>
    existsSync(join(home, name)) ? readFileSync(join(home, name), "utf8") : "";
  const yarn = read(YARNRC);
  const npm = read(NPMRC);
  const route = (v: string | undefined) => (v ?? "none").replace(/\/+$/, "");
  const days = (n: number | undefined) => (n === undefined ? "unset" : `${n} days`);
  const pairs: [string, string, string][] = [
    [
      `@${REGISTRY.scope} registry`,
      route(getYaml(yarn, YARN.route)),
      route(getIni(npm, NPM.route)),
    ],
    ["token", tokenSource(getYaml(yarn, YARN.token)), tokenSource(getIni(npm, NPM.token))],
    [
      "age gate",
      // Unset, Yarn's own default applies (1 day in Yarn 4) and npm has none: they disagree.
      days(gateDays(getYaml(yarn, YARN.gate))),
      days(getIni(npm, NPM.gate) === undefined ? undefined : Number(getIni(npm, NPM.gate))),
    ],
  ];
  const yarnGap = unexempt(routedScopes(yarn), preapprovedGlobs(yarn));
  const npmGap = unexempt(npmRoutedScopes(npm), getIniList(npm, NPM.exempt));
  return [
    ...pairs
      .filter(([, a, b]) => a !== b)
      .map(([what, a, b]) => `${what}: ~/${YARNRC} ${a}, ~/${NPMRC} ${b}`),
    ...(yarnGap.length > 0 ? [`not exempt: ~/${YARNRC} routes ${yarnGap.join(", ")}`] : []),
    ...(npmGap.length > 0 ? [`not exempt: ~/${NPMRC} routes ${npmGap.join(", ")}`] : []),
  ];
}
