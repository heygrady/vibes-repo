import { AGE_GATE, DEPENDABOT, gateMet, repoGate } from "../age-gate/index.ts";
import type { Finding } from "../finding.ts";

const WHY = "against supply-chain attacks (toolchain skill, references/sharing.md)";

function finding(
  severity: Finding["severity"],
  key: string,
  fixable: boolean,
  message: string,
): Finding {
  return { rule: "age-gate", severity, path: ".", key, fixable, message };
}

/**
 * `age-gate`: the repo's `.yarnrc.yml` holds third-party versions back `AGE_GATE.days` and exempts
 * every scope it routes to its own registry. Four findings, by key:
 * - `exempt` (error, fixable): a routed scope missing from `npmPreapprovedPackages`, so Yarn
 *   refuses our own fresh version as "quarantined";
 * - `gate` (warning, fixable): `npmMinimalAgeGate` unset or under 7 days, unless `vibes.json`
 *   `ageGate.disabled` opts out;
 * - `dependabot` (warning): `.github/dependabot.yml`'s npm `cooldown` is shorter or misses a scope;
 * - `yarn` (warning): the repo's Yarn predates the gate (4.10); it alone is reported, as `fix`
 *   must not write a key that Yarn refuses.
 * A repo with no `.yarnrc.yml` is not a Yarn repo and has none.
 */
export function checkAgeGate(root: string): Finding[] {
  const state = repoGate(root);
  if (!state) return [];
  const [major, minor] = AGE_GATE.yarnFloor;
  if (!state.knows)
    return [
      finding(
        "warning",
        "yarn",
        false,
        `Yarn ${state.yarn} predates the age gate (npmMinimalAgeGate needs Yarn ${major}.${minor}+, and older Yarn refuses the key): upgrade Yarn (yarn set version stable), then pkg-doctor fix --rule age-gate.`,
      ),
    ];
  const out: Finding[] = [];
  if (state.unexempt.length > 0)
    out.push(
      finding(
        "error",
        "exempt",
        true,
        `.yarnrc.yml routes ${state.unexempt.join(", ")} to its own registry but does not list it in npmPreapprovedPackages: those are ours, and the age gate would refuse a fresh version as "quarantined".`,
      ),
    );
  if (state.optOut) return out;
  if (!gateMet(state.days))
    out.push(
      finding(
        "warning",
        "gate",
        true,
        `.yarnrc.yml ${state.days === undefined ? "sets no npmMinimalAgeGate" : "has npmMinimalAgeGate under 7 days"}: third-party versions wait ${AGE_GATE.days} days ${WHY}; opt out with vibes.json ageGate.disabled and a reason.`,
      ),
    );
  if (state.dependabot.length > 0)
    out.push(
      finding(
        "warning",
        "dependabot",
        false,
        `${DEPENDABOT} does not match the age gate: ${state.dependabot.join("; ")} (gh-repo skill, Dependabot).`,
      ),
    );
  return out;
}
