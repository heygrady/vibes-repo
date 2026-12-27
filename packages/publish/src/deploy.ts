import { spawnSync } from "node:child_process";
import { basename } from "node:path";
import type { AppDeployMode, VibesConfig } from "@heygrady/vibes-config";

export interface AppDeployPlan {
  readonly dir: string;
  readonly host: string;
  readonly mode: AppDeployMode;
  readonly action: "run" | "no-op";
  readonly script?: string;
  readonly reason: string;
}

const GIT_INTEGRATED_HOSTS = new Set(["vercel", "github-pages"]);

/** Default deploy mode for a host when `apps.<dir>.deployMode` is omitted. */
export function defaultDeployMode(host: string): AppDeployMode {
  return GIT_INTEGRATED_HOSTS.has(host) ? "git-integrated" : "ci-deployed";
}

/**
 * Pure planner for app deployments on release (from `vibes.json` `apps` and root `package.json`
 * scripts). `git-integrated` hosts (Vercel, GitHub Pages) deploy automatically on push to `main`
 * (and skip `[skip ci]` release commits); `ci-deployed` hosts (Firebase, Cloudflare, custom) run
 * their declared `deployScript` or root `deploy:<folder>` script.
 */
export function planAppDeploys(
  config: VibesConfig | undefined,
  scripts: Readonly<Record<string, string>>,
): AppDeployPlan[] {
  const apps = config?.apps;
  if (!apps) return [];
  const plans: AppDeployPlan[] = [];
  for (const [dir, target] of Object.entries(apps)) {
    if (target.host === "none") continue;
    const mode = target.deployMode ?? defaultDeployMode(target.host);
    if (mode === "git-integrated") {
      plans.push({
        dir,
        host: target.host,
        mode,
        action: "no-op",
        reason: `git-integrated (${target.host} deploys automatically on push to main)`,
      });
      continue;
    }
    const folder = basename(dir);
    const candidate = target.deployScript ?? `deploy:${folder}`;
    if (scripts[candidate]) {
      plans.push({
        dir,
        host: target.host,
        mode,
        action: "run",
        script: candidate,
        reason: `yarn ${candidate} -> ${target.host}`,
      });
    } else {
      plans.push({
        dir,
        host: target.host,
        mode,
        action: "no-op",
        reason: `no root script "${candidate}" (add it or set apps.${dir}.deployScript)`,
      });
    }
  }
  return plans;
}

/** Execute planned `ci-deployed` app deployments, reporting `run` or `no-op` per app. */
export function runAppDeploys(
  root: string,
  plans: readonly AppDeployPlan[],
  options: {
    readonly vars?: Readonly<Record<string, string | undefined>>;
    readonly stream?: boolean;
    readonly say?: (line: string) => void;
  } = {},
): void {
  for (const plan of plans) {
    if (plan.action === "no-op" || !plan.script) {
      options.say?.(`deploy ${plan.dir}: no-op: ${plan.reason}`);
      continue;
    }
    const done = spawnSync("yarn", [plan.script], {
      cwd: root,
      env: { ...(options.vars ?? process.env) },
      encoding: "utf8",
      stdio: options.stream ? "inherit" : "pipe",
    });
    if (done.error) throw new Error(`deploy ${plan.dir}: ${done.error.message}`);
    if (done.status !== 0) {
      const why = (done.stderr || done.stdout || "").trim();
      throw new Error(`deploy ${plan.dir} (yarn ${plan.script}) failed${why ? `: ${why}` : ""}`);
    }
    options.say?.(`deploy ${plan.dir}: run (${plan.reason})`);
  }
}
