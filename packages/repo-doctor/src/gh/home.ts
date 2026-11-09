import { literalSecrets, registryDrift } from "../registry/index.ts";
import { ok, type Row, warn } from "./row.ts";

const CEREMONY = "gh-repo skill, references/local-secrets.md";

/**
 * `home secrets`: `~/.yarnrc.yml` and `~/.npmrc` name their tokens (`${NAME}`) instead of
 * holding them, and none holding one is readable by others. Files only; no value is printed.
 */
export function checkHomeSecrets(home: string): Row {
  const found = literalSecrets(home);
  if (found.length === 0) return ok("home secrets", "~/.yarnrc.yml and ~/.npmrc name their tokens");
  const open = found.filter((f) => f.worldReadable);
  const detail = found
    .map(
      (f) =>
        `${f.file} holds a literal token (${f.literals.join(", ")})${f.worldReadable ? ` and is world-readable (${f.worldReadable})` : ""}`,
    )
    .join("; ");
  const chmod = open.length > 0 ? `chmod 600 ${open.map((f) => f.file).join(" ")}; then ` : "";
  return warn("home secrets", detail, `${chmod}move each to the keychain (${CEREMONY})`);
}

/**
 * `registry config`: the two clients' files agree on our scope, its token and the age gate, and
 * each exempts every scope it routes to its own registry.
 */
export function checkRegistryConfig(home: string): Row {
  const drift = registryDrift(home);
  if (drift.length === 0) return ok("registry config", "~/.yarnrc.yml and ~/.npmrc agree");
  return warn("registry config", drift.join("; "), "repo-doctor registry --apply");
}
