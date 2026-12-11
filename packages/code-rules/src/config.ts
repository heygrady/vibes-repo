import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import type { SizeExemption } from "./rules/index.ts";

export const CONFIG_FILE = "code-rules.json";
export const BASELINE_FILE = "code-rules.baseline.json";

/**
 * `code-rules.json`: size exemptions (each with its reason), where the ownership map lives, the
 * repo's own pattern rules, and for a legacy repo the `off` entries and the baseline file. With neither of the last two it is
 * strict mode, as before.
 */
export interface CodeRulesConfig {
  readonly sizeExemptions: Readonly<Record<string, SizeExemption>>;
  readonly ownershipDoc?: string;
  /** Raw `off` entries; `validateOff` sorts the valid from the broken. */
  readonly off?: unknown;
  /** Raw `patterns` (declared rules); `validatePatterns` sorts the valid from the broken. */
  readonly patterns?: unknown;
  /** Where the baseline is (absolute): `baseline` in the config, beside the config file. */
  readonly baselinePath: string;
  /** How findings about the config name it: `code-rules.json`, or the path given. */
  readonly label: string;
}

/**
 * The config at the repo root, or at `configPath` (another place, so a repo can be checked
 * without writing into it). Paths in it are relative to the config file.
 */
export function loadConfig(root: string, configPath?: string): CodeRulesConfig {
  const path = configPath ? resolve(configPath) : join(root, CONFIG_FILE);
  const raw = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as Partial<CodeRulesConfig> & { baseline?: string })
    : {};
  const rel = relative(resolve(root), path);
  return {
    sizeExemptions: raw.sizeExemptions ?? {},
    ownershipDoc: raw.ownershipDoc,
    off: raw.off,
    patterns: raw.patterns,
    baselinePath: join(dirname(path), raw.baseline ?? BASELINE_FILE),
    label: rel.startsWith("..") ? path : rel,
  };
}
