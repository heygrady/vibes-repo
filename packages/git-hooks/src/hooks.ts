import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HookConfig } from "./config.ts";
import { formatStaged } from "./format.ts";
import { runGate } from "./gates.ts";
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
  const out: string[] = [];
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
  const cachePath = gitPath(root, "vibes-hooks/last.json");
  const cached = existsSync(cachePath)
    ? (JSON.parse(readFileSync(cachePath, "utf8")) as Cached)
    : undefined;
  if (cached?.key === key)
    return {
      lines: [...out, "(same tree as the last check)", ...cached.lines],
      exitCode: exit(config, cached.ok),
    };
  const results = await Promise.all(
    config.gates.map((g) => runGate(root, g, config.timeoutSeconds)),
  );
  const lines = results.flatMap(summarize);
  const ok = results.every((r) => r.ok);
  writeFileSync(cachePath, JSON.stringify({ key, lines, ok } satisfies Cached));
  return { lines: [...out, ...lines], exitCode: exit(config, ok) };
}

function exit(config: HookConfig, ok: boolean): number {
  return config.block && !ok ? 1 : 0;
}

/**
 * Commit what pre-commit formatted, one `style(<scope>): format` commit per scope, then the
 * changeset pass for the commit just made (`@heygrady/publish`, in repos with `.changeset/`).
 */
export async function postCommit(root: string): Promise<HookOutcome> {
  if (process.env.VIBES_HOOKS_FORMAT_COMMIT || process.env.VIBES_PUBLISH_COMMIT)
    return { lines: [], exitCode: 0 };
  const made = git(root, ["rev-parse", "HEAD"]);
  const lines = formatCommits(root, made.slice(0, 7));
  if (existsSync(join(root, ".changeset/config.json")))
    lines.push(...(await changesets(root, made)));
  return { lines, exitCode: 0 };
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

/** A repo opts in to changesets with `.changeset/config.json`; the pass reports when it is skipped. */
async function changesets(root: string, sha: string): Promise<string[]> {
  try {
    const publish = await import("@heygrady/publish");
    return publish.changesetPass(root, sha);
  } catch (error) {
    return [`changeset pass skipped: ${(error as Error).message}`];
  }
}
