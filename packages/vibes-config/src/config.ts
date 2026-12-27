import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnvName, type EnvName } from "./classes.ts";
import { type SchemaError, validate } from "./schema.ts";

export const CONFIG_FILE = "vibes.json";

/** The `$schema` a repo writes: the linked package's copy. */
export const SCHEMA_REF = "./node_modules/@heygrady/vibes-config/vibes.schema.json";

export type RepoKind = "standards" | "template" | "library" | "app" | "workbench";
export type Destination = "tags" | "github-packages" | "npm" | "git-tag" | "py-index" | "app-hosts";
export type CiMode = "auto" | "pr-version" | "manual";
export type AppDeployMode = "git-integrated" | "ci-deployed";

export interface PublishConfig {
  readonly strategy: "none" | "tags" | "registry";
  readonly push?: boolean;
  /** The upstream; default origin. `none` opts the repo out of GitHub fully. */
  readonly remote?: string;
  /** The repo merges through PRs (work-loop GitHub mode). */
  readonly prs?: boolean;
  /** How `vibes-publish ci` runs on main: `"pr-version"` (default) or `"auto"`. */
  readonly ciMode?: CiMode;
  /** Pass `--provenance` when publishing to npmjs.com via OIDC Trusted Publishing. */
  readonly provenance?: boolean;
  /** The ceremony stops ready to merge and waits for `--merge`; default false (it goes through). */
  readonly checkpoint?: boolean;
  readonly destinations?: readonly Destination[];
}

export interface PinConfig {
  readonly backend?: "git" | "index";
  readonly index?: string;
  readonly indexUrl?: string;
}

/** The facts an environment entry may carry; which ones a class takes is in the schema. */
export interface EnvironmentEntry {
  readonly hosts?: readonly string[];
  readonly host?: string;
  readonly docs?: string;
  readonly notes?: string;
  /** Declared but switched off, with the reason: the no-op helper refuses it. */
  readonly disabled?: string;
  /** A worker on lease that may go away: the no-op helper prints a notice. */
  readonly lease?: boolean;
  readonly [fact: string]: unknown;
}

export interface AppTarget {
  readonly host: string;
  readonly deployMode?: AppDeployMode;
  readonly deployScript?: string;
  readonly project?: string;
  readonly environments?: readonly string[];
  readonly docs?: string;
}

export interface ModelEntry {
  readonly name: string;
  readonly path: string;
  readonly docs?: string;
}

/** `vibes.json`, as the schema allows it. */
export interface VibesConfig {
  readonly kind: RepoKind;
  readonly visibility: "private" | "public";
  readonly publish: PublishConfig;
  readonly crossRepo?: { readonly pin?: PinConfig };
  readonly apps?: Readonly<Record<string, AppTarget>>;
  readonly environments: Readonly<Record<string, EnvironmentEntry>>;
  readonly admission?: {
    readonly ledger?: string;
    readonly resources?: Readonly<Record<string, Record<string, unknown>>>;
    readonly docs?: string;
  };
  readonly archive?: { readonly root: string; readonly target?: string; readonly docs?: string };
  readonly index?: { readonly models?: readonly ModelEntry[] };
  readonly committed?: CommittedConfig;
  readonly ageGate?: AgeGateConfig;
  /** The brands the repo uses, by package name (pkg-doctor `docs/brands.md`). */
  readonly brands?: readonly string[];
}

/** The age gate's opt-out: a default in every repo, so only turning it off is declared. */
export interface AgeGateConfig {
  /** Why the repo's `.yarnrc.yml` does not set the 7-day gate. */
  readonly disabled: string;
  readonly docs?: string;
}

/** What may be committed: the per-file limit and the repo's exemptions beyond the defaults. */
export interface CommittedConfig {
  /** MiB per tracked file; default 1. */
  readonly maxMB?: number;
  /** Repo-relative globs added to the default exemptions (lockfiles, `.yarn/releases`). */
  readonly exempt?: readonly string[];
  readonly docs?: string;
}

/** What reading found: the config, or why it is not usable; `missing` when there is no file. */
export type ReadResult =
  | { readonly ok: true; readonly config: VibesConfig; readonly path: string }
  | {
      readonly ok: false;
      readonly missing: boolean;
      readonly path: string;
      readonly errors: SchemaError[];
    };

/** Read and validate `<root>/vibes.json` against the schema. */
export function readVibesConfig(root: string): ReadResult {
  const path = join(root, CONFIG_FILE);
  if (!existsSync(path))
    return {
      ok: false,
      missing: true,
      path,
      errors: [{ path: CONFIG_FILE, message: "not found" }],
    };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    const message = `is not JSON: ${(error as Error).message}`;
    return { ok: false, missing: false, path, errors: [{ path: CONFIG_FILE, message }] };
  }
  const errors = validate(raw);
  return errors.length === 0
    ? { ok: true, config: raw as VibesConfig, path }
    : { ok: false, missing: false, path, errors };
}

/** The config when the file is there and valid, else undefined (for callers with a default). */
export function vibesConfigOrUndefined(root: string): VibesConfig | undefined {
  const read = readVibesConfig(root);
  return read.ok ? read.config : undefined;
}

/** The environments the repo declares, parsed (`worker:5090` -> worker named 5090). */
export function declaredEnvironments(
  config: VibesConfig,
): (EnvName & { entry: EnvironmentEntry })[] {
  return Object.entries(config.environments).flatMap(([key, entry]) => {
    const env = parseEnvName(key);
    return env ? [{ ...env, entry }] : [];
  });
}
