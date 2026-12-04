import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { CHANGESET_DIR, LEGACY_PYTHON_DIR } from "./changesets.ts";

/** The old opt-in: the changesets CLI's config. Read only when there is no `vibes.json`. */
export const LEGACY_CONFIG = `${CHANGESET_DIR}/config.json`;

export interface Versioning {
  /** The repo versions its packages: `status`, `version` and `ci` plan from git history. */
  readonly on: boolean;
  /** The key that decided it, for people. */
  readonly why: string;
  /** What is left of the changesets layout that vibes-publish does not honour; one line each. */
  readonly warnings: readonly string[];
}

/**
 * Whether the repo versions, from `vibes.json` `publish.strategy` (ADR 0003): `tags` or
 * `registry` versions, `none` never does. A repo with no valid `vibes.json` falls back to the old
 * opt-in, `.changeset/config.json`, during the migration. Warns, never ignores, on a leftover
 * changesets config with fields vibes-publish does not read (`fixed`, `linked`, `ignore`, pre
 * mode) and on override files still under `.changeset/python/`.
 */
export function versioning(root: string): Versioning {
  const warnings = leftovers(root);
  const strategy = vibesConfigOrUndefined(root)?.publish.strategy;
  if (strategy)
    return { on: strategy !== "none", why: `vibes.json publish.strategy ${strategy}`, warnings };
  if (existsSync(join(root, LEGACY_CONFIG)))
    return {
      on: true,
      why: `${LEGACY_CONFIG} (the old opt-in)`,
      warnings: [
        `${LEGACY_CONFIG} is the old opt-in: set vibes.json publish.strategy (tags or registry) and delete it`,
        ...warnings,
      ],
    };
  return { on: false, why: "no vibes.json publish.strategy", warnings };
}

function leftovers(root: string): string[] {
  const out: string[] = [];
  const path = join(root, LEGACY_CONFIG);
  if (existsSync(path)) {
    let config: Record<string, unknown> = {};
    try {
      config = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    } catch {
      out.push(`${LEGACY_CONFIG} is not JSON; vibes-publish does not read it: delete it`);
    }
    const unsupported = ["fixed", "linked", "ignore"].filter((key) => {
      const v = config[key];
      return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null;
    });
    if (unsupported.length > 0)
      out.push(
        `${LEGACY_CONFIG} sets ${unsupported.join(", ")}: vibes-publish does not honour them (every package versions on its own; ADR 0003)`,
      );
  }
  if (existsSync(join(root, CHANGESET_DIR, "pre.json")))
    out.push(
      `${CHANGESET_DIR}/pre.json: changesets pre mode is not supported; versions are plain x.y.z`,
    );
  const python = join(root, LEGACY_PYTHON_DIR);
  if (existsSync(python) && readdirSync(python).some((f) => f.endsWith(".md")))
    out.push(
      `${LEGACY_PYTHON_DIR}/ is the old layout: move override files up into ${CHANGESET_DIR}/ (one flat folder for every language)`,
    );
  return out;
}
