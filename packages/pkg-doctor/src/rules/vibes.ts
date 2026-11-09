import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkHomes, CONFIG_FILE, readVibesConfig, type VibesConfig } from "@heygrady/vibes-config";
import type { Finding } from "../finding.ts";
import type { RuleId } from "../layers.ts";

const SPEC = "toolchain skill, references/vibes-config.md";

function finding(
  rule: RuleId,
  severity: Finding["severity"],
  key: string,
  message: string,
): Finding {
  return { rule, severity, path: ".", key, message, fixable: false };
}

/** Facts in vibes.json that should match the repo: apps and models are folders, destinations have a script. */
function crossChecks(root: string, config: VibesConfig): Finding[] {
  const out: Finding[] = [];
  const warn = (key: string, message: string) =>
    out.push(finding("vibes-config", "warning", key, message));
  for (const app of Object.keys(config.apps ?? {}))
    if (!existsSync(join(root, app))) warn(`apps ${app}`, `apps.${app}: no such folder.`);
  for (const model of config.index?.models ?? [])
    if (!existsSync(join(root, model.path)))
      warn(`model ${model.name}`, `index.models ${model.name}: no folder ${model.path}.`);
  if (
    Object.keys(config.apps ?? {}).length > 0 &&
    !Object.keys(config.environments).some((k) => k.split(":")[0] === "app")
  )
    warn("app-class", "apps lists deployment targets but environments has no app class.");
  const registry = (config.publish.destinations ?? []).filter(
    (d) => d === "github-packages" || d === "py-index",
  );
  if (registry.length > 0) {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    if (!pkg.scripts?.["release:destinations"])
      warn(
        "destinations",
        `publish.destinations names ${registry.join(", ")} but package.json has no release:destinations script (publish skill).`,
      );
  }
  return out;
}

/** A `pin` left in pkg-doctor.json: it moved to vibes.json `crossRepo.pin`, its one home. */
function movedPin(root: string): Finding[] {
  try {
    const raw = JSON.parse(readFileSync(join(root, "pkg-doctor.json"), "utf8")) as {
      pin?: unknown;
    };
    if (raw.pin === undefined) return [];
  } catch {
    return [];
  }
  return [
    finding(
      "vibes-config",
      "error",
      "moved pin",
      "pkg-doctor.json pin moved to vibes.json crossRepo.pin; move it and delete it here (pkg-doctor no longer reads it).",
    ),
  ];
}

/**
 * `vibes-config`: the repo's `vibes.json` is there and valid against its schema; `vibes-home`:
 * it copies nothing with a natural home (package.json, pyproject, tsconfig, Slurm...) and its
 * `docs` pointers resolve. A missing file is an error: every adopted repo has one (`repo-create`
 * writes it; adopting adds it).
 */
export function checkVibesConfig(root: string): Finding[] {
  const read = readVibesConfig(root);
  if (!read.ok && read.missing)
    return [
      finding(
        "vibes-config",
        "error",
        "missing",
        `no ${CONFIG_FILE}: the repo-level decisions (kind, visibility, publishing, environments) have no home (${SPEC}).`,
      ),
      ...movedPin(root),
    ];
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(read.path, "utf8"));
  } catch {
    raw = undefined;
  }
  const homes = raw === undefined ? [] : checkHomes(root, raw);
  const homed = new Set(homes.map((h) => h.path));
  const out: Finding[] = homes.map((h) =>
    finding("vibes-home", h.severity, h.path, `${CONFIG_FILE} ${h.path} ${h.message}.`),
  );
  if (!read.ok)
    out.push(
      ...read.errors
        .filter((e) => !homed.has(e.path))
        .map((e) =>
          finding(
            "vibes-config",
            "error",
            e.path,
            `${CONFIG_FILE} ${e.path} ${e.message} (${SPEC}).`,
          ),
        ),
    );
  else out.push(...crossChecks(root, read.config));
  return [...out, ...movedPin(root)];
}
