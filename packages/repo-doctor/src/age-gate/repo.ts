import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { setYaml, getYaml } from "../registry/yaml.ts";
import { readText } from "../workspaces.ts";
import { dependabotMismatch } from "./dependabot.ts";
import { AGE_GATE, globOf } from "./policy.ts";
import { gateDays, preapprovedGlobs, routedScopes, withPreapproval } from "./scopes.ts";
import { knowsGate, yarnVersion } from "./yarn.ts";

export const YARNRC = ".yarnrc.yml";

/** The repo's age gate as `.yarnrc.yml`, `vibes.json` and Dependabot have it. */
export interface RepoGate {
  /** The Yarn the repo runs, when `yarnPath` or `packageManager` says. */
  readonly yarn?: string;
  /** False when that Yarn predates the gate: nothing may be written, nothing else is asked. */
  readonly knows: boolean;
  /** `vibes.json` `ageGate.disabled`: the reason the repo opted out of the gate. */
  readonly optOut?: string;
  /** `npmMinimalAgeGate` in days; undefined when unset, NaN when unreadable. */
  readonly days?: number;
  /** The exemption globs of the routed scopes missing from `npmPreapprovedPackages`. */
  readonly unexempt: string[];
  /** Where `.github/dependabot.yml` disagrees (empty when absent). */
  readonly dependabot: string[];
}

/** The repo's gate, or undefined when it has no `.yarnrc.yml` (not a Yarn Berry repo). */
export function repoGate(root: string): RepoGate | undefined {
  const yml = readText(root, YARNRC);
  if (yml === "") return undefined;
  const yarn = yarnVersion(root, yml);
  const globs = routedScopes(yml).map(globOf);
  const listed = preapprovedGlobs(yml);
  const optOut = vibesConfigOrUndefined(root)?.ageGate?.disabled;
  return {
    ...(yarn ? { yarn } : {}),
    knows: knowsGate(yarn),
    ...(optOut ? { optOut } : {}),
    days: gateDays(getYaml(yml, ["npmMinimalAgeGate"])),
    unexempt: globs.filter((g) => !listed.includes(g)),
    dependabot: dependabotMismatch(root, AGE_GATE.days, globs),
  };
}

/** True when the gate is set to at least the policy's days. */
export const gateMet = (days: number | undefined): boolean =>
  days !== undefined && !Number.isNaN(days) && days >= AGE_GATE.days;

/**
 * Write what the gate asks of `.yarnrc.yml`: `exempt` preapproves every routed scope, `gate` sets
 * `npmMinimalAgeGate: 7d` (unless opted out). Nothing on a Yarn older than 4.10, which refuses
 * both keys. Returns one line per change.
 */
export function fixRepoGate(root: string, what: readonly ("exempt" | "gate")[]): string[] {
  const state = repoGate(root);
  if (!state?.knows) return [];
  let yml = readText(root, YARNRC);
  const lines: string[] = [];
  if (what.includes("exempt"))
    for (const glob of state.unexempt) {
      yml = withPreapproval(yml, glob);
      lines.push(`${YARNRC}: npmPreapprovedPackages ${glob}`);
    }
  if (what.includes("gate") && !state.optOut && !gateMet(state.days)) {
    yml = setYaml(yml, ["npmMinimalAgeGate"], `${AGE_GATE.days}d`);
    lines.push(`${YARNRC}: npmMinimalAgeGate ${AGE_GATE.days}d`);
  }
  if (lines.length > 0) writeFileSync(join(root, YARNRC), yml);
  return lines;
}
