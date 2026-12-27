import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type CiMode, type VibesConfig, vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { git, tryGit } from "./git.ts";

/** The branch releases land on. */
export const MAIN = "main";

/** A stage or step's precondition: met (`run`), or not, with the reason it is a no-op. */
export type Gate = { readonly run: true } | { readonly run: false; readonly reason: string };

const yes: Gate = { run: true };
const no = (reason: string): Gate => ({ run: false, reason });

/** Everything the release stages decide on, read once before anything runs. */
export interface ReleaseFacts {
  readonly branch: string;
  /** On a branch in a PR repo with an upstream: the branch goes through its PR. */
  readonly viaPr: boolean;
  /** The upstream to push to, when the GitHub stage runs. */
  readonly remote: string;
  /** The GitHub stage: an upstream, not opted out, and pushing. */
  readonly github: Gate;
  /** The repo has `.github/workflows`: CI to wait for. */
  readonly workflows: boolean;
  /** Running inside CI: no waiting on itself, no resync. */
  readonly inCi: boolean;
  /** Registry publishing gate (`publish.strategy === "registry"` and GitHub gate met). */
  readonly registry: Gate;
  /** True when root `package.json` defines a custom `release:destinations` hook script. */
  readonly customPublishScript: boolean;
  /** Pass `--provenance` to `yarn npm publish` (npmjs.com OIDC Trusted Publishing). */
  readonly provenance: boolean;
  /** How `vibes-publish ci` runs on main: `"pr-version"` (default) or `"auto"`. */
  readonly ciMode: CiMode;
  /** The root `build` script (the local precheck). */
  readonly build: Gate;
  /** `apps/<name> -> <host>` for every app with a deployment target. */
  readonly apps: readonly string[];
}

const truthy = (v: string | undefined) => v !== undefined && v !== "" && v !== "0" && v !== "false";

/** What gathering reads: git, `vibes.json`, `package.json` and the workflows folder. */
export interface ReleaseInputs {
  readonly branch: string;
  readonly config: VibesConfig | undefined;
  /** The configured remote exists in git. */
  readonly remoteExists: boolean;
  /** `.github/workflows` holds a YAML file. */
  readonly workflows: boolean;
  /** The root `package.json` scripts. */
  readonly scripts: Readonly<Record<string, string>>;
  /** The `--push`/`--no-push` override. */
  readonly push: boolean | undefined;
  readonly vars: Readonly<Record<string, string | undefined>>;
}

function readScripts(root: string): Record<string, string> {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  return manifest.scripts ?? {};
}

function hasWorkflows(root: string): boolean {
  const dir = join(root, ".github/workflows");
  return existsSync(dir) && readdirSync(dir).some((f) => /\.ya?ml$/.test(f));
}

/**
 * The GitHub stage's precondition, in order: the repo has not opted out (`publish.remote` none),
 * it has an upstream (the remote exists in git), and it pushes (`--push`/`--no-push`, else
 * `publish.push`, default true with a vibes.json; without one, only `--push`).
 */
function githubGate(
  config: VibesConfig | undefined,
  remote: string,
  remoteExists: boolean,
  push: boolean | undefined,
): Gate {
  if (config?.publish.remote === "none")
    return no("vibes.json publish.remote is none: this repo opted out of GitHub");
  if (!remoteExists) return no(`no upstream (git remote ${remote} is not set)`);
  if (push === false) return no("--no-push");
  if (push === true) return yes;
  if (!config) return no("no vibes.json: no push without --push");
  if (config.publish.push === false) return no("vibes.json publish.push is false");
  return yes;
}

function registryGate(config: VibesConfig | undefined, github: Gate): Gate {
  if (!github.run) return no(`the registry needs GitHub (${github.reason})`);
  const strategy = config?.publish.strategy ?? "tags";
  if (strategy !== "registry") return no(`publish.strategy is ${strategy}`);
  return yes;
}

/** The decisions, pure: the facts a run acts on, from what gathering read. */
export function decideFacts(input: ReleaseInputs): ReleaseFacts {
  const { branch, config, scripts, vars } = input;
  const remote = config?.publish.remote ?? "origin";
  const github = githubGate(config, remote, input.remoteExists, input.push);
  const apps = Object.entries(config?.apps ?? {})
    .filter(([, app]) => app.host !== "none")
    .map(([dir, app]) => `${dir} -> ${app.host}`);
  return {
    branch,
    viaPr: branch !== MAIN && github.run && config?.publish.prs === true,
    remote,
    github,
    workflows: input.workflows,
    inCi: truthy(vars.GITHUB_ACTIONS) || truthy(vars.CI) || vars.VIBES_ENV?.split(":")[0] === "ci",
    registry: registryGate(config, github),
    customPublishScript: Boolean(scripts["release:destinations"]),
    provenance: config?.publish.provenance === true,
    ciMode: config?.publish.ciMode ?? "pr-version",
    build: scripts.build ? yes : no("no root build script"),
    apps,
  };
}

/** Read the facts for a run. `push` is the `--push`/`--no-push` override. */
export function releaseFacts(
  root: string,
  push?: boolean,
  vars: Readonly<Record<string, string | undefined>> = process.env,
): ReleaseFacts {
  const config = vibesConfigOrUndefined(root);
  const remote = config?.publish.remote ?? "origin";
  return decideFacts({
    branch: git(root, ["rev-parse", "--abbrev-ref", "HEAD"]),
    config,
    remoteExists: tryGit(root, ["remote", "get-url", remote]) !== undefined,
    workflows: hasWorkflows(root),
    scripts: readScripts(root),
    push,
    vars,
  });
}
