import { readText } from "../workspaces.ts";
import { AGE_GATE } from "./policy.ts";

/**
 * The Yarn the repo runs: the version in `yarnPath` (`.yarn/releases/yarn-4.18.1.cjs`), else the
 * root `packageManager` (`yarn@4.18.1`); undefined when neither says.
 */
export function yarnVersion(root: string, yml: string): string | undefined {
  const path = /^yarnPath:\s*["']?([^"'\n]+)/m.exec(yml)?.[1] ?? "";
  const fromPath = /yarn-(\d+\.\d+\.\d+)/.exec(path)?.[1];
  if (fromPath) return fromPath;
  try {
    const pm = (JSON.parse(readText(root, "package.json") || "{}") as { packageManager?: string })
      .packageManager;
    return /^yarn@(\d+\.\d+\.\d+)/.exec(pm ?? "")?.[1];
  } catch {
    return undefined;
  }
}

/** False when `version` is below Yarn 4.10, which refuses the gate's keys; true when unknown. */
export function knowsGate(version: string | undefined): boolean {
  if (!version) return true;
  const [major = 0, minor = 0] = version.split(".").map(Number);
  const [fMajor, fMinor] = AGE_GATE.yarnFloor;
  return major > fMajor || (major === fMajor && minor >= fMinor);
}
