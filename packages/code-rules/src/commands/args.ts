import { existsSync } from "node:fs";

/** The arguments `check` and `baseline` share. */
export const root = {
  type: "positional",
  required: false,
  description: "The repo to check (default: where the command runs)",
} as const;

export const config = {
  type: "string",
  description: "Read code-rules.json from here instead (its baseline sits beside it)",
} as const;

/** Refuse a root or a `--config` that is not there, so a typo is not reported as "ok". */
export function refuseMissingRoot(dir: string, configPath?: string): boolean {
  const missing = !existsSync(dir)
    ? `no such folder: ${dir}`
    : configPath !== undefined && !existsSync(configPath)
      ? `no such config: ${configPath}`
      : undefined;
  if (!missing) return false;
  console.error(`code-rules: ${missing}`);
  process.exitCode = 2;
  return true;
}

/** The first line git wrote to stderr, or the error's message. */
export function gitMessage(error: unknown): string {
  const stderr = (error as { stderr?: string }).stderr?.trim().split("\n")[0];
  return stderr || (error as Error).message;
}
