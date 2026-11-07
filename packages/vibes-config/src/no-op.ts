import { hostname as osHostname } from "node:os";
import { parseEnvName, type EnvName } from "./classes.ts";
import { declaredEnvironments, type VibesConfig } from "./config.ts";

/**
 * What an environment-sensitive command does in one environment: run it, hand it to another
 * class (`queue:worker`), use published outputs only (`read`), or nothing, with the reason.
 */
export type Action = "run" | "read" | `queue:${string}` | `no-op: ${string}`;

/** A command's declaration, per class (`worker`) or per named instance (`worker:5090`). */
export type EnvPlan = Readonly<Record<string, Action>>;

export type Decision =
  | { readonly kind: "run"; readonly env: EnvName; readonly how: string }
  | { readonly kind: "read"; readonly env: EnvName; readonly how: string }
  | { readonly kind: "queue"; readonly env: EnvName; readonly how: string; readonly to: EnvName }
  | { readonly kind: "no-op"; readonly env: EnvName; readonly how: string; readonly reason: string }
  | {
      readonly kind: "refuse";
      readonly env?: EnvName;
      readonly how?: string;
      readonly message: string;
    };

export interface EnvOptions {
  /** `--env`, when the command was given one. */
  readonly env?: string | undefined;
  /** The repo's vibes.json, when it has one: declared classes, hosts for detection. */
  readonly config?: VibesConfig | undefined;
  /** Default `process.env`. */
  readonly vars?: Readonly<Record<string, string | undefined>>;
  /** Default `os.hostname()`. */
  readonly hostname?: string;
}

type Detected = { readonly env: EnvName; readonly how: string } | { readonly refuse: string };

const truthy = (v: string | undefined) => v !== undefined && v !== "" && v !== "0" && v !== "false";

/** The runtime signals, most specific first. Each names a class; none guesses a name. */
const SIGNALS: readonly (readonly [string, string])[] = [
  ["SLURM_JOB_ID", "worker"],
  ["RUNPOD_POD_ID", "cloud"],
  ["GITHUB_ACTIONS", "ci"],
  ["CI", "ci"],
  ["VERCEL", "app"],
  ["CF_PAGES", "app"],
  ["FIREBASE_CONFIG", "app"],
];

const short = (host: string) => host.toLowerCase().split(".")[0] ?? "";

/**
 * A class (or `class:name`) as the repo declares it: `worker` names its one worker; a class
 * with two instances must be named. With no config, the name stands as given.
 */
function resolve(given: EnvName, how: string, config: VibesConfig | undefined): Detected {
  if (!config) return { env: given, how };
  const declared = declaredEnvironments(config).filter((e) => e.class === given.class);
  const exact = declared.find((e) => e.key === given.key);
  if (exact) return { env: exact, how };
  if (given.name !== undefined || declared.length === 0)
    return { refuse: `${given.key} (${how}) is not in vibes.json environments` };
  if (declared.length > 1)
    return {
      refuse: `${given.key} (${how}) is ambiguous: name one of ${declared.map((e) => e.key).join(", ")} with --env`,
    };
  return { env: declared[0] as EnvName, how };
}

/** The declared environment whose `host` or `hosts` names this machine. */
function byHost(config: VibesConfig | undefined, host: string): EnvName | undefined {
  if (!config) return undefined;
  return declaredEnvironments(config).find(({ entry }) =>
    [entry.host, ...(entry.hosts ?? [])].some(
      (h) => typeof h === "string" && short(h) === short(host),
    ),
  );
}

/**
 * Which environment this is, conservatively: `--env`, then `VIBES_ENV`, then a runtime signal
 * (Slurm, RunPod, CI, an app host), then a declared host name. With none of those it is `local`,
 * but only when vibes.json's local lists no `hosts` (listing them makes an unknown machine a
 * refusal). It never guesses between two instances of a class.
 */
export function detectEnv(options: EnvOptions = {}): Detected {
  const { config } = options;
  const vars = options.vars ?? process.env;
  const host = options.hostname ?? osHostname();
  const asked = options.env ?? (truthy(vars.VIBES_ENV) ? vars.VIBES_ENV : undefined);
  if (asked !== undefined) {
    const parsed = parseEnvName(asked);
    const how = options.env !== undefined ? "--env" : "VIBES_ENV";
    if (!parsed) return { refuse: `${how} ${asked} is not <class> or <class>:<name>` };
    return resolve(parsed, how, config);
  }
  for (const [name, cls] of SIGNALS)
    if (truthy(vars[name])) {
      const signalled = resolve({ class: cls as EnvName["class"], key: cls }, `$${name}`, config);
      // On the worker under Slurm, the host picks between two workers.
      const named = "refuse" in signalled ? byHost(config, host) : undefined;
      return named?.class === cls ? { env: named, how: `$${name} on ${host}` } : signalled;
    }
  const matched = byHost(config, host);
  if (matched) return { env: matched, how: `host ${host}` };
  const local = config ? declaredEnvironments(config).filter((e) => e.class === "local") : [];
  if (local.some((e) => (e.entry.hosts ?? []).length > 0))
    return { refuse: `${host} is not a declared host and no --env was given` };
  return resolve({ class: "local", key: "local" }, "no signal: local", config);
}

/** `queue:worker:5090` -> worker named 5090. */
function parseAction(
  action: string,
):
  | { kind: "run" | "read" }
  | { kind: "queue"; to: string }
  | { kind: "no-op"; reason: string }
  | undefined {
  if (action === "run" || action === "read") return { kind: action };
  if (action.startsWith("queue:")) return { kind: "queue", to: action.slice("queue:".length) };
  const noop = /^no-op:\s*(\S.*)$/.exec(action);
  return noop ? { kind: "no-op", reason: (noop[1] ?? "").trim() } : undefined;
}

const FORMS = "run, queue:<class>, read or no-op: <reason>";

/**
 * What `command` does here. A class with no entry is a refusal, never a silent skip or run;
 * so is an environment vibes.json does not declare, or an action that is not one of the four.
 */
export function decide(command: string, plan: EnvPlan, options: EnvOptions = {}): Decision {
  const detected = detectEnv(options);
  if ("refuse" in detected) return { kind: "refuse", message: `${command}: ${detected.refuse}` };
  const { env, how } = detected;
  const action = plan[env.key] ?? plan[env.class];
  const refuse = (why: string): Decision => ({
    kind: "refuse",
    env,
    how,
    message: `${command}: ${why}`,
  });
  if (action === undefined)
    return refuse(`declares nothing for ${env.key} (${how}); give it ${FORMS}`);
  const parsed = parseAction(action);
  if (!parsed) return refuse(`"${action}" for ${env.key} is not ${FORMS}`);
  if (parsed.kind !== "queue") return { ...parsed, env, how };
  const to = parseEnvName(parsed.to);
  if (!to) return refuse(`${action}: ${parsed.to} is not an environment class`);
  if (to.class === env.class) return refuse(`${action} queues ${env.key} to itself`);
  return { kind: "queue", env, how, to };
}

/**
 * The decision, with its line on stderr for a no-op or a refusal, and the exit code to stop
 * with: 0 for a no-op, 1 for a refusal, undefined when the command goes on (run, read, queue).
 */
export function guard(
  command: string,
  plan: EnvPlan,
  options: EnvOptions = {},
  log: (line: string) => void = (line) => console.error(line),
): { readonly decision: Decision; readonly exitCode: number | undefined } {
  const decision = decide(command, plan, options);
  if (decision.kind === "no-op") {
    log(`${command}: no-op in ${decision.env.key} (${decision.how}): ${decision.reason}`);
    return { decision, exitCode: 0 };
  }
  if (decision.kind === "refuse") {
    log(`${decision.message}. Refusing (vibes-config, explicit no-op).`);
    return { decision, exitCode: 1 };
  }
  return { decision, exitCode: undefined };
}
