/**
 * The environment classes, in one place with the schema's `environments` keys (a test keeps the
 * two in step, and the Python package's list too). Renaming one is this list, the schema and
 * the Python `CLASSES`.
 */
export const ENV_CLASSES = ["local", "worker", "cloud", "ci", "app", "agent"] as const;

export type EnvClass = (typeof ENV_CLASSES)[number];

/** An environment: its class and, for a named instance (`worker:5090`), the name. */
export interface EnvName {
  readonly class: EnvClass;
  readonly name?: string;
  /** As written: `worker` or `worker:5090`. */
  readonly key: string;
}

const NAME = /^[a-z0-9][a-z0-9-]*$/;

export function isEnvClass(value: string): value is EnvClass {
  return (ENV_CLASSES as readonly string[]).includes(value);
}

/** `worker:5090` -> worker named 5090; undefined when it is not `<class>` or `<class>:<name>`. */
export function parseEnvName(key: string): EnvName | undefined {
  const [cls = "", name, ...rest] = key.split(":");
  if (rest.length > 0 || !isEnvClass(cls)) return undefined;
  if (name === undefined) return { class: cls, key };
  return NAME.test(name) ? { class: cls, name, key } : undefined;
}
