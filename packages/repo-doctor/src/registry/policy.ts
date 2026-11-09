import { AGE_GATE } from "../age-gate/policy.ts";
import { OWN_SCOPE } from "../links/yarnrc.ts";

/**
 * The machine's registry config, the one source both clients' files are written from (gh-repo
 * skill, `references/local-secrets.md`): our scope's registry, its token by the name of the
 * keychain item the login profile exports, and the age gate. Exempt from the gate is every scope
 * each file routes to its own registry (ours, a collaborator's), derived from the file, never
 * listed here (`age-gate/scopes.ts`): our fresh versions are trusted; a third party's wait.
 */
export const REGISTRY = {
  scope: OWN_SCOPE,
  server: "https://npm.pkg.github.com",
  /** The env var (and `vibes-local` keychain account) that holds the token. */
  tokenEnv: "GITHUB_PACKAGES_TOKEN",
  ageDays: AGE_GATE.days,
} as const;

/** `~/.yarnrc.yml` and `~/.npmrc`, under `home`. */
export const YARNRC = ".yarnrc.yml";
export const NPMRC = ".npmrc";

/** A value that names a variable (`${NAME}`, `${NAME:-}`) rather than holding a secret. */
export const BY_NAME = /^["']?\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-[^}]*)?\}["']?$/;

/** The variable a token value names, `literal` when it holds the secret itself, or `none`. */
export function tokenSource(value: string | undefined): string {
  const v = value?.trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
  if (v === "") return "none";
  return BY_NAME.exec(v)?.[1] ?? "literal";
}
