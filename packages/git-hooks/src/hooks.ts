import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { type BackupRunner, excludeRebuilt } from "@heygrady/repo-doctor";
import type { HookConfig } from "./config.ts";
import { formatStaged } from "./format.ts";
import { type GateResult, runGate } from "./gates.ts";
import { diskLines } from "./disk.ts";
import { changedSinceHead, commitOnly, git, gitPath, stagedFiles, treeKey } from "./git.ts";
import { groupByScope } from "./scope.ts";
import { summarize } from "./summary.ts";

export interface HookOutcome {
  readonly lines: string[];
  readonly exitCode: number;
}

interface Cached {
  readonly key: string;
  readonly lines: string[];
  readonly ok: boolean;
}

/**
 * Format the staged files (committed right after, by post-commit), then run the gates on the
 * working tree, quietly. A tree already checked reuses the last result, so a commit pass of many
 * commits runs the gates once.
 */
export async function preCommit(root: string, config: HookConfig): Promise<HookOutcome> {
  const staged = stagedFiles(root);
  const out: string[] = diskLines(root);
  const formatted = formatStaged(root, config.format, staged);
  if (formatted.length > 0) {
    writeFileSync(gitPath(root, "vibes-hooks/formatted"), formatted.join("\n"));
    out.push(
      `formatted ${formatted.length} file(s); they follow this commit as style(<scope>): format`,
    );
  }
  const skip = config.skip.map((p) => new RegExp(p));
  if (config.gates.length === 0 || staged.every((f) => skip.some((re) => re.test(f))))
    return { lines: out, exitCode: 0 };
  const key = treeKey(root);
  const cached = readCache(root);
  if (cached?.key === key)
    return {
      lines: [...out, "(same tree as the last check)", ...cached.lines],
      exitCode: exit(config, cached.ok),
    };
  const results = await Promise.all(
    config.gates.map((g) => runGate(root, g, config.timeoutSeconds)),
  );
  const { lines, ok } = writeCache(root, key, results);
  return { lines: [...out, ...lines], exitCode: exit(config, ok) };
}

function readCache(root: string): Cached | undefined {
  const path = gitPath(root, "vibes-hooks/last.json");
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Cached) : undefined;
}

function writeCache(root: string, key: string, results: readonly GateResult[]): Cached {
  const cached = { key, lines: results.flatMap(summarize), ok: results.every((r) => r.ok) };
  writeFileSync(gitPath(root, "vibes-hooks/last.json"), JSON.stringify(cached));
  return cached;
}

/** A gate someone else ran on the working tree as it is now (`vibes-flow commit --plan`). */
export interface RanGate {
  /** The shell command, as in `vibes-hooks.json` (`yarn check`). */
  readonly command: string;
  readonly ok: boolean;
  readonly output: string;
  readonly seconds: number;
}

/**
 * Record gates run outside the hook as pre-commit's result for the working tree as it is now, so
 * the commits that follow on this tree reuse it instead of running them again. Only when every
 * configured gate ran (matched by command, or by the `coveredBy` command that answers it: a full
 * `yarn test` for a changed-only test gate) within the hook's time budget, in the ci environment
 * class as the hook runs them (`VIBES_ENV=ci`, the caller's promise): anything less records
 * nothing and returns false, and pre-commit runs the gates itself.
 */
export function recordGates(root: string, config: HookConfig, ran: readonly RanGate[]): boolean {
  if (config.gates.length === 0) return false;
  const results: GateResult[] = [];
  for (const gate of config.gates) {
    const r = ran.find((g) => g.command === gate.command || g.command === gate.coveredBy);
    if (!r || r.seconds > config.timeoutSeconds) return false;
    const log = gitPath(root, `vibes-hooks/${gate.name}.log`);
    writeFileSync(log, r.output);
    results.push({
      name: gate.name,
      ok: r.ok,
      timedOut: false,
      seconds: r.seconds,
      output: r.output,
      log,
    });
  }
  writeCache(root, treeKey(root), results);
  return true;
}

function exit(config: HookConfig, ok: boolean): number {
  return config.block && !ok ? 1 : 0;
}

/**
 * Commit what pre-commit formatted, one `style(<scope>): format` commit per scope. Nothing else:
 * versions come from git history (ADR 0003), so no changeset is kept per commit.
 */
export async function postCommit(root: string, runner?: BackupRunner): Promise<HookOutcome> {
  if (process.env.VIBES_HOOKS_FORMAT_COMMIT || process.env.VIBES_PUBLISH_COMMIT)
    return { lines: [], exitCode: 0 };
  const made = git(root, ["rev-parse", "HEAD"]);
  const lines = formatCommits(root, made.slice(0, 7));
  return { lines: [...lines, ...keepOutOfBackup(root, runner)], exitCode: 0 };
}

/** A `node_modules` or `.venv` made since the last commit goes out of Time Machine: a tenth of a
 * second, a line only when there was one, never in the way of a commit. */
function keepOutOfBackup(root: string, runner?: BackupRunner): string[] {
  if (process.env.CI || !runner) return [];
  try {
    return excludeRebuilt(root, runner).map((p) => `out of Time Machine (rebuildable): ${p}`);
  } catch {
    return [];
  }
}

function formatCommits(root: string, after: string): string[] {
  const listPath = gitPath(root, "vibes-hooks/formatted");
  if (!existsSync(listPath)) return [];
  const files = readFileSync(listPath, "utf8").split("\n").filter(Boolean);
  rmSync(listPath);
  const changed = changedSinceHead(root, files);
  const lines: string[] = [];
  for (const [scope, group] of groupByScope(changed)) {
    const message = `style(${scope}): format\n\nFormatting for ${after}; formatting is always safe.\n\nCommitted-by: vibes-hooks (post-commit), format pass`;
    lines.push(
      `${commitOnly(root, group, message)} style(${scope}): format (${group.length} file(s))`,
    );
  }
  return lines;
}
